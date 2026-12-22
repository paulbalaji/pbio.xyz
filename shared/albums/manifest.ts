import type { AlbumConfig } from "@config/albums";
import { getSelectionSource, type AlbumConfigEnv } from "./config";

export type AlbumImage = {
  src: string;
  objectKey: string;
  alt: string;
  capturedAt: string;
  width: number;
  height: number;
};

export type AlbumManifest = {
  generatedAt: string;
  images: AlbumImage[];
  schemaVersion?: 1;
  slug: string;
};

export type AlbumManifestValidation = {
  criticalIssues: string[];
  manifest?: AlbumManifest;
  warnings: string[];
};

const manifestCache = new Map<string, { expiresAt: number; manifest?: AlbumManifest }>();
// Only selection lookups bypass the in-isolate TTL. Always read both current edge
// responses, but reuse validation and indexes for identical JSON documents.
const selectionDocuments = new Map<string, { text: string; manifest: AlbumManifest }>();
const manifestPending = new Map<string, Promise<AlbumManifest | undefined>>();
const manifestImageIndexes = new WeakMap<AlbumManifest, Map<string, AlbumImage>>();
const manifestCacheTtlMs = 60_000;
const manifestEdgeCacheTtlSeconds = 60;
export const albumManifestSchemaVersion = 1;

export const getAlbumManifestKey = (album: Pick<AlbumConfig, "slug">) =>
  `manifests/albums/${album.slug}.json`;

const getAlbumManifestEdgeCacheKey = (album: Pick<AlbumConfig, "slug">) =>
  new Request(new URL(`/__pbio-album-manifest-cache/${album.slug}.json`, "https://pbio.xyz"));

const getAlbumManifestImage = (manifest: AlbumManifest, objectKey: string) => {
  let imageIndex = manifestImageIndexes.get(manifest);

  if (!imageIndex) {
    imageIndex = new Map(manifest.images.map((image) => [image.objectKey, image]));
    manifestImageIndexes.set(manifest, imageIndex);
  }

  return imageIndex.get(objectKey);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isManifestImage = (
  image: unknown,
  album: Pick<AlbumConfig, "prefix" | "slug">,
  seenObjectKeys: Set<string>,
) => {
  if (!isRecord(image)) {
    return "image is not an object";
  }

  const objectKey = image.objectKey;
  const src = image.src;
  const capturedAt = image.capturedAt;
  const width = image.width;
  const height = image.height;
  const alt = image.alt;

  if (typeof objectKey !== "string" || !objectKey.startsWith(album.prefix)) {
    return "image objectKey is outside the album prefix";
  }

  if (seenObjectKeys.has(objectKey)) {
    return `duplicate image objectKey ${objectKey}`;
  }

  seenObjectKeys.add(objectKey);

  if (typeof src !== "string" || src !== `/r2/${objectKey}`) {
    return `image src does not match objectKey ${objectKey}`;
  }

  if (typeof alt !== "string" || alt.length === 0) {
    return `image alt is missing for ${objectKey}`;
  }

  if (typeof capturedAt !== "string" || Number.isNaN(Date.parse(capturedAt))) {
    return `image capturedAt is invalid for ${objectKey}`;
  }

  if (
    typeof width !== "number" ||
    typeof height !== "number" ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return `image dimensions are invalid for ${objectKey}`;
  }

  return undefined;
};

export const validateAlbumManifest = (
  value: unknown,
  album: Pick<AlbumConfig, "prefix" | "slug">,
): AlbumManifestValidation => {
  const criticalIssues: string[] = [];
  const warnings: string[] = [];

  if (!isRecord(value)) {
    return {
      criticalIssues: ["manifest is not an object"],
      warnings,
    };
  }

  if (value.schemaVersion !== albumManifestSchemaVersion) {
    warnings.push("manifest schemaVersion is missing or stale");
  }

  if (value.slug !== album.slug) {
    criticalIssues.push(`manifest slug does not match ${album.slug}`);
  }

  if (typeof value.generatedAt !== "string" || Number.isNaN(Date.parse(value.generatedAt))) {
    criticalIssues.push("manifest generatedAt is invalid");
  }

  if (!Array.isArray(value.images)) {
    criticalIssues.push("manifest images is not an array");
  } else {
    const seenObjectKeys = new Set<string>();

    for (const image of value.images) {
      const issue = isManifestImage(image, album, seenObjectKeys);

      if (issue) {
        if (issue.startsWith("duplicate image objectKey ")) {
          warnings.push(issue);
        } else {
          criticalIssues.push(issue);
        }
      }
    }
  }

  return {
    criticalIssues,
    manifest: criticalIssues.length === 0 ? (value as AlbumManifest) : undefined,
    warnings,
  };
};

const loadAlbumManifest = async (
  bucket: R2Bucket | undefined,
  album: AlbumConfig,
  edgeOnly = false,
) => {
  if (!bucket) {
    return undefined;
  }

  // Selection membership must reflect edge purges even on an already warm Worker.
  const cached = edgeOnly ? undefined : manifestCache.get(album.slug);

  if (cached && cached.expiresAt > Date.now()) {
    return cached.manifest;
  }

  const pending = edgeOnly ? undefined : manifestPending.get(album.slug);

  if (pending) {
    return pending;
  }

  const request = (async () => {
    const edgeCache =
      typeof caches === "undefined" ? undefined : await caches.open("pbio-album-manifests-v1");
    const edgeCacheKey = getAlbumManifestEdgeCacheKey(album);

    if (edgeCache) {
      try {
        const cachedResponse = await edgeCache.match(edgeCacheKey);

        if (cachedResponse) {
          if (edgeOnly) {
            const text = await cachedResponse.text();
            const previous = selectionDocuments.get(album.slug);
            if (previous?.text === text) return previous.manifest;
            const { manifest } = validateAlbumManifest(JSON.parse(text), album);
            if (manifest) {
              selectionDocuments.set(album.slug, { text, manifest });
              return manifest;
            }
          } else {
            const { manifest } = validateAlbumManifest(await cachedResponse.json(), album);
            if (manifest) return manifest;
          }
        }
      } catch {
        // Local and preview runtimes may not provide a functional zone cache.
      }
    }

    const object = await bucket.get(getAlbumManifestKey(album));

    if (!object) {
      return undefined;
    }

    const validation = validateAlbumManifest(await object.json(), album);
    const manifest = validation.manifest;

    if (manifest && edgeCache) {
      try {
        await edgeCache.put(
          edgeCacheKey,
          Response.json(manifest, {
            headers: {
              "Cache-Control": `public, max-age=${manifestEdgeCacheTtlSeconds}`,
              "Cache-Tag": `album-manifest-${album.slug}`,
            },
          }),
        );
      } catch {
        // R2 remains the source of truth when edge caching is unavailable.
      }
    }

    return manifest;
  })();

  if (edgeOnly) return request;
  manifestPending.set(album.slug, request);

  try {
    const manifest = await request;
    manifestCache.set(album.slug, { expiresAt: Date.now() + manifestCacheTtlMs, manifest });
    return manifest;
  } finally {
    if (manifestPending.get(album.slug) === request) {
      manifestPending.delete(album.slug);
    }
  }
};

const loadAlbumContent = async (
  album: AlbumConfig,
  bucket: R2Bucket | undefined,
  env: AlbumConfigEnv,
) => {
  if (!album.isSelection) {
    const manifest = await loadAlbumManifest(bucket, album);
    return manifest && { manifest, sourceKey: undefined };
  }

  const source = getSelectionSource(album.slug, env);
  if (!source) return undefined;
  const [selection, original] = await Promise.all([
    loadAlbumManifest(bucket, album, true),
    loadAlbumManifest(bucket, source, true),
  ]);
  if (!selection || !original) return undefined;
  const sourceKey = ({ objectKey }: AlbumImage) => {
    const file = objectKey.slice(album.prefix.length);
    if (!/^[a-z0-9_-]+\.jpg$/i.test(file)) return undefined;
    return getAlbumManifestImage(original, source.prefix + file)?.objectKey;
  };
  return { manifest: selection, sourceKey };
};

export const loadAlbumImages = async (
  album: AlbumConfig,
  bucket: R2Bucket | undefined,
  env: AlbumConfigEnv,
) => {
  const content = await loadAlbumContent(album, bucket, env);
  if (!content) return [];
  const { manifest, sourceKey } = content;
  return sourceKey ? manifest.images.filter(sourceKey) : manifest.images;
};

export const loadAlbumImage = async (
  album: AlbumConfig,
  objectKey: string,
  bucket: R2Bucket | undefined,
  env: AlbumConfigEnv,
) => {
  const content = await loadAlbumContent(album, bucket, env);
  if (!content) return undefined;
  const image = getAlbumManifestImage(content.manifest, objectKey);
  if (!image) return undefined;
  const storageKey = content.sourceKey ? content.sourceKey(image) : objectKey;
  return storageKey ? { image, storageKey } : undefined;
};
