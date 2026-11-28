import { albums, getAlbumBySlug, getStaticAlbumPreview, type AlbumConfig } from "@config/albums";
import type { AlbumImageReference } from "@config/album-covers";
import { isAlbumPasswordHash, type AlbumAuthEnv } from "@shared/auth/album-session";

export type AlbumConfigEnv = AlbumAuthEnv & {
  ALBUM_PASSWORD_HASHES?: string;
  PRIVATE_ALBUMS?: string;
};

type PrivateAlbumConfig = {
  albums: Map<string, AlbumConfig>;
  previews: Map<string, { cover: AlbumImageReference; featured: AlbumImageReference[] }>;
};

const parseJson = (value: string | undefined): unknown => {
  if (value) {
    try {
      return JSON.parse(value);
    } catch {
      // Reject malformed configuration without logging secret material.
    }
  }
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const isDate = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value));
const isSortDate = (value: unknown): value is string =>
  typeof value === "string" && Number.isFinite(Date.parse(value));
const optionalString = (value: unknown) => value === undefined || typeof value === "string";
const isPositiveDimension = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;

const isPrivateAlbum = (value: unknown): value is AlbumConfig => {
  if (!isRecord(value)) {
    return false;
  }

  const {
    cover,
    date,
    dateDisplay,
    dedupeBy,
    description,
    imageSlug,
    listed,
    location,
    prefix,
    slug,
    sortDate,
    title,
    visibility,
  } = value;

  return (
    typeof slug === "string" &&
    slugPattern.test(slug) &&
    prefix === `albums/${slug}/` &&
    !getAlbumBySlug(slug) &&
    listed === false &&
    (visibility === "password" || visibility === "unlisted") &&
    typeof title === "string" &&
    title.trim().length > 0 &&
    typeof description === "string" &&
    typeof cover === "string" &&
    /^\/(?!\/)[^\\?#\s]+$/.test(cover) &&
    !cover.includes("..") &&
    isDate(date) &&
    (sortDate === undefined || isSortDate(sortDate)) &&
    optionalString(location) &&
    (dateDisplay === undefined || dateDisplay === "day" || dateDisplay === "month") &&
    (dedupeBy === undefined || dedupeBy === "capture-time-and-dimensions") &&
    (imageSlug === undefined || imageSlug === slug) &&
    !Object.hasOwn(value, "passwordHash")
  );
};

const isAlbumImage = (value: unknown, prefix: string): value is AlbumImageReference => {
  if (!isRecord(value)) {
    return false;
  }

  const { alt, height, objectKey, src, width } = value;

  return (
    typeof objectKey === "string" &&
    objectKey.startsWith(prefix) &&
    /^[a-zA-Z0-9_/-]+\.jpg$/.test(objectKey) &&
    src === `/r2/${objectKey}` &&
    typeof alt === "string" &&
    alt.trim().length > 0 &&
    isPositiveDimension(width) &&
    isPositiveDimension(height)
  );
};

const parsePrivateAlbums = (json: string | undefined): PrivateAlbumConfig | undefined => {
  const data = parseJson(json);

  if (!isRecord(data) || !Array.isArray(data.albums) || !isRecord(data.previews)) {
    return undefined;
  }

  const privateAlbums: PrivateAlbumConfig["albums"] = new Map();
  const previews: PrivateAlbumConfig["previews"] = new Map();

  for (const album of data.albums) {
    if (!isPrivateAlbum(album) || privateAlbums.has(album.slug)) {
      return undefined;
    }

    privateAlbums.set(album.slug, album);
  }

  for (const [slug, preview] of Object.entries(data.previews)) {
    const album = privateAlbums.get(slug);

    if (
      !album ||
      !isRecord(preview) ||
      !isAlbumImage(preview.cover, album.prefix) ||
      !Array.isArray(preview.featured) ||
      !preview.featured.every((image: unknown) => isAlbumImage(image, album.prefix))
    ) {
      return undefined;
    }

    previews.set(slug, { cover: preview.cover, featured: preview.featured });
  }

  return { albums: privateAlbums, previews };
};

let privateAlbumsCache:
  | { json: string | undefined; data: PrivateAlbumConfig | undefined }
  | undefined;
let passwordHashesCache: { json: string | undefined; data: unknown } | undefined;

const getPrivateAlbumConfig = (env: AlbumConfigEnv) => {
  if (!privateAlbumsCache || privateAlbumsCache.json !== env.PRIVATE_ALBUMS) {
    privateAlbumsCache = { json: env.PRIVATE_ALBUMS, data: parsePrivateAlbums(env.PRIVATE_ALBUMS) };
  }

  return privateAlbumsCache.data;
};

export const getRuntimeAlbumBySlug = (slug: string, env: AlbumConfigEnv) =>
  getAlbumBySlug(slug) ?? getPrivateAlbumConfig(env)?.albums.get(slug);

export const getRuntimeAlbums = (env: AlbumConfigEnv) => [
  ...Object.values(albums),
  ...(getPrivateAlbumConfig(env)?.albums.values() ?? []),
];

export const getConfiguredAlbumPreview = (album: AlbumConfig, env: AlbumConfigEnv) =>
  album.listed === false
    ? getPrivateAlbumConfig(env)?.previews.get(album.slug)
    : getStaticAlbumPreview(album.imageSlug);

export const getAlbumPasswordHash = (album: AlbumConfig, env: AlbumConfigEnv) => {
  if (album.visibility !== "password") {
    return undefined;
  }

  if (!passwordHashesCache || passwordHashesCache.json !== env.ALBUM_PASSWORD_HASHES) {
    passwordHashesCache = {
      json: env.ALBUM_PASSWORD_HASHES,
      data: parseJson(env.ALBUM_PASSWORD_HASHES),
    };
  }

  const hashes = passwordHashesCache.data;
  const hash =
    isRecord(hashes) && Object.hasOwn(hashes, album.slug) ? hashes[album.slug] : undefined;

  return typeof hash === "string" && isAlbumPasswordHash(hash) ? hash : undefined;
};
