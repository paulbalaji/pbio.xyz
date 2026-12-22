import type { AlbumConfig } from "@config/albums";
import { verifyAlbumSession } from "@shared/auth/album-session";
import { albumSocialPreviewWidth, isAllowedImageWidth } from "@shared/images/variants";
import { loadAlbumPreviews } from "@shared/site-config/runtime";
import {
  getAlbumPasswordHash,
  getConfiguredAlbumPreview,
  getRuntimeAlbumBySlug,
  getSelectionSource,
  type AlbumConfigEnv,
} from "./config";
import { getAlbumManifestImage, loadAlbumManifest, type AlbumImage } from "./manifest";

export type AlbumAsset = {
  album: AlbumConfig;
  image: AlbumImage;
  storageKey: string;
};

const publicCacheControl = "public, max-age=31536000, immutable";
const privateCacheControl = "private, no-store, max-age=0, must-revalidate";

export type AlbumAssetAccess = {
  cacheControl: string;
  canRead: boolean;
};

const albumCoverObjectKey = (album: AlbumConfig) =>
  album.cover.startsWith("/r2/") ? album.cover.slice("/r2/".length) : undefined;

const staticAlbumPublicPreviewObjectKeys = (album: AlbumConfig, env: AlbumConfigEnv) => {
  const coverObjectKey = albumCoverObjectKey(album);
  const staticPreview = getConfiguredAlbumPreview(album, env);

  return new Set(
    [
      coverObjectKey,
      staticPreview?.cover.objectKey,
      ...(staticPreview?.featured.map((image) => image.objectKey) ?? []),
    ].filter(Boolean),
  );
};

const staticAlbumSocialPreviewObjectKeys = (album: AlbumConfig, env: AlbumConfigEnv) => {
  const coverObjectKey = albumCoverObjectKey(album);
  const staticPreview = getConfiguredAlbumPreview(album, env);

  if (album.listed === false) {
    return new Set([staticPreview?.cover.objectKey ?? coverObjectKey].filter(Boolean));
  }

  return new Set([coverObjectKey, staticPreview?.cover.objectKey].filter(Boolean));
};

const isSocialPreviewRequest = (request: Request) => {
  const url = new URL(request.url);

  return (
    url.searchParams.get("preview") === "social" &&
    url.searchParams.get("f") === "jpeg" &&
    Number(url.searchParams.get("w")) === albumSocialPreviewWidth
  );
};

const isPublicSocialPreviewDerivative = async (
  album: AlbumConfig,
  image: Pick<AlbumImage, "objectKey">,
  request: Request,
  env: AlbumConfigEnv,
  bucket: R2Bucket | undefined,
) => {
  if (!isSocialPreviewRequest(request)) {
    return false;
  }

  if (staticAlbumSocialPreviewObjectKeys(album, env).has(image.objectKey)) {
    return true;
  }

  if (album.listed === false || !album.imageSlug) {
    return false;
  }

  return (
    (await loadAlbumPreviews(bucket, { bypassCache: true }))[album.imageSlug]?.cover.objectKey ===
    image.objectKey
  );
};

const isStaticPublicListedPreviewDerivative = (
  album: AlbumConfig,
  image: Pick<AlbumImage, "objectKey">,
  request: Request,
  env: AlbumConfigEnv,
) => {
  const url = new URL(request.url);
  const width = Number(url.searchParams.get("w"));

  if (!(
    album.listed !== false &&
    Number.isFinite(width) &&
    isAllowedImageWidth(Math.round(width))
  )) {
    return false;
  }

  return staticAlbumPublicPreviewObjectKeys(album, env).has(image.objectKey);
};

const isDynamicPublicListedPreviewDerivative = async (
  album: AlbumConfig,
  image: Pick<AlbumImage, "objectKey">,
  request: Request,
  bucket: R2Bucket | undefined,
) => {
  const url = new URL(request.url);
  const width = Number(url.searchParams.get("w"));

  if (
    !(album.listed !== false && Number.isFinite(width) && isAllowedImageWidth(Math.round(width))) ||
    !album.imageSlug
  ) {
    return false;
  }

  const preview = (await loadAlbumPreviews(bucket, { bypassCache: true }))[album.imageSlug];
  const previewObjectKeys = new Set([
    preview?.cover.objectKey,
    ...(preview?.featured.map((featuredImage) => featuredImage.objectKey) ?? []),
  ]);

  return previewObjectKeys.has(image.objectKey);
};

export const getAlbumAssetAccess = async (
  asset: AlbumAsset,
  request: Request,
  env: AlbumConfigEnv,
  bucket?: R2Bucket,
): Promise<AlbumAssetAccess> => {
  if (asset.album.visibility === "public") {
    return { cacheControl: publicCacheControl, canRead: true };
  }

  if (await isPublicSocialPreviewDerivative(asset.album, asset.image, request, env, bucket)) {
    return { cacheControl: publicCacheControl, canRead: true };
  }

  if (asset.album.visibility === "unlisted") {
    return { cacheControl: privateCacheControl, canRead: true };
  }

  if (isStaticPublicListedPreviewDerivative(asset.album, asset.image, request, env)) {
    return { cacheControl: publicCacheControl, canRead: true };
  }

  if (
    await verifyAlbumSession(asset.album.slug, getAlbumPasswordHash(asset.album, env), request, env)
  ) {
    return { cacheControl: privateCacheControl, canRead: true };
  }

  if (await isDynamicPublicListedPreviewDerivative(asset.album, asset.image, request, bucket)) {
    return { cacheControl: publicCacheControl, canRead: true };
  }

  return { cacheControl: privateCacheControl, canRead: false };
};

export const getAlbumAssetByObjectKey = async (
  objectKey: string,
  bucket: R2Bucket | undefined,
  env: AlbumConfigEnv,
): Promise<AlbumAsset | undefined> => {
  const [, slug] = objectKey.match(/^albums\/([^/]+)\//) ?? [];
  const album = slug ? getRuntimeAlbumBySlug(slug, env) : undefined;

  if (!album) {
    return undefined;
  }

  const manifest = await loadAlbumManifest(bucket, album);
  const image = manifest ? getAlbumManifestImage(manifest, objectKey) : undefined;

  if (!image) return undefined;
  if (!album.isSelection) return { album, image, storageKey: objectKey };

  // Both manifests must list this exact file. Keep the source URL and password policy separate.
  const source = getSelectionSource(album.slug, env);
  const file = objectKey.slice(album.prefix.length);
  if (!source || !/^[a-z0-9_-]+\.jpg$/i.test(file)) return undefined;
  const storageKey = source.prefix + file;
  const original = await loadAlbumManifest(bucket, source);
  if (!original || !getAlbumManifestImage(original, storageKey)) return undefined;
  return { album, image, storageKey };
};
