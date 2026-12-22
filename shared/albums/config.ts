import { albums, getAlbumBySlug, getStaticAlbumPreview, type AlbumConfig } from "@config/albums";
import type { AlbumImageReference } from "@config/album-covers";
import { isAlbumPasswordHash, type AlbumAuthEnv } from "@shared/auth/album-session";

export type AlbumConfigEnv = AlbumAuthEnv & {
  ALBUM_PASSWORD_HASHES?: string;
  PRIVATE_ALBUMS?: string;
  PRIVATE_ALBUMS_2?: string;
  PRIVATE_ALBUMS_3?: string;
  ALBUM_PASSWORD_HASHES_2?: string;
};

type PrivateAlbumConfig = {
  albums: Map<string, AlbumConfig & { selectionSlug?: string }>;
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
    (value.selectionSlug === undefined ||
      (visibility === "password" &&
        typeof value.selectionSlug === "string" &&
        slugPattern.test(value.selectionSlug))) &&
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

// Each Worker secret is limited to 5 KB. Validate each part before merging.
const loadPrivateAlbums = (parts: string[]) => {
  const merged: PrivateAlbumConfig = { albums: new Map(), previews: new Map() };
  for (const json of parts) {
    const part = parsePrivateAlbums(json);
    if (!part) return undefined;
    for (const [slug, album] of part.albums) {
      if (merged.albums.has(slug)) return undefined;
      merged.albums.set(slug, album);
    }
    for (const [slug, preview] of part.previews) merged.previews.set(slug, preview);
  }
  return merged;
};

const loadPasswordHashes = (parts: string[]) => {
  const hashes = new Map<string, unknown>();
  for (const json of parts) {
    const part = parseJson(json);
    if (!isRecord(part)) return undefined;
    for (const [slug, hash] of Object.entries(part)) {
      if (hashes.has(slug)) return undefined;
      hashes.set(slug, hash);
    }
  }
  return hashes;
};

const cacheParts = <T>(load: (parts: string[]) => T) => {
  let cache: { parts: string[]; data: T } | undefined;
  return (...values: (string | undefined)[]) => {
    const parts = values.filter((value) => value !== undefined);
    if (
      !cache ||
      cache.parts.length !== parts.length ||
      parts.some((part, i) => part !== cache?.parts[i])
    ) {
      cache = { parts, data: load(parts) };
    }
    return cache.data;
  };
};

const privateAlbums = cacheParts(loadPrivateAlbums);
const passwordHashes = cacheParts(loadPasswordHashes);
const getPrivateAlbumConfig = (env: AlbumConfigEnv) =>
  privateAlbums(env.PRIVATE_ALBUMS, env.PRIVATE_ALBUMS_2, env.PRIVATE_ALBUMS_3);

export const getRuntimeAlbumBySlug = (slug: string, env: AlbumConfigEnv) =>
  getAlbumBySlug(slug) ?? getPrivateAlbumConfig(env)?.albums.get(slug);

export const getSelectionSource = (slug: string, env: AlbumConfigEnv) => {
  const sources = [...(getPrivateAlbumConfig(env)?.albums.values() ?? [])].filter(
    (album) => album.selectionSlug === slug,
  );
  return sources.length === 1 ? sources[0] : undefined;
};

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

  const hash = passwordHashes(env.ALBUM_PASSWORD_HASHES, env.ALBUM_PASSWORD_HASHES_2)?.get(
    album.slug,
  );
  return typeof hash === "string" && isAlbumPasswordHash(hash) ? hash : undefined;
};
