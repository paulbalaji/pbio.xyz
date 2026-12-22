import type { AlbumConfig } from "../../config/albums";
import {
  getConfiguredAlbumPreview,
  getRuntimeAlbums,
  type AlbumConfigEnv,
} from "../../shared/albums/config";
import {
  getAlbumManifestKey,
  validateAlbumManifest,
  type AlbumManifest,
} from "../../shared/albums/manifest";
import { mapWithConcurrency } from "../../shared/concurrency";
import {
  preGeneratedImageWidths,
  preGeneratedModernImageWidths,
} from "../../shared/images/variants";
import { loadAlbumPreviews, type AlbumPreviewMap } from "../../shared/site-config/runtime";

export type Env = AlbumConfigEnv & {
  AUDIT_CONCURRENCY?: string;
  IMAGE_SERVICE: Fetcher;
  MAX_IMAGES_PER_RUN?: string;
  IMAGES: ImagesBinding;
  PHOTO_BUCKET: R2Bucket;
  RECONCILE_TOKEN?: string;
  SOURCE_SCAN_LIMIT?: string;
  VARIANT_GENERATION_LIMIT?: string;
};

type ManifestImage = AlbumManifest["images"][number];

type ImageAudit = {
  image: ManifestImage;
  missingAvifWidths: number[];
  missingWidths: number[];
  originalExists: boolean;
};

type AlbumReconcileResult = {
  auditedImages: number;
  completedAlbum: boolean;
  generatedVariants: number;
  manifestCriticalIssues: string[];
  manifestWarnings: string[];
  missingManifest: boolean;
  missingOriginals: string[];
  missingVariants: number;
  nextImageIndex: number;
  sourceScanTruncated: boolean;
  sourceScannedOriginals: number;
  staleCoverReferences: string[];
  skippedVariants: number;
  slug: string;
  totalImages: number;
  transformFailures: { error: string; format: string; objectKey: string; width: number }[];
  untrackedOriginals: string[];
};

type ReconcileCursor = {
  albumIndex: number;
  imageIndex: number;
  updatedAt: string;
};

const variantQuality = 82;
const cursorKey = "state/reconcile-albums/cursor.json";
const maxAuditConcurrency = 24;
const maxGenerationLimit = 25;
const maxImagesPerRun = 180;
const maxSourceScanLimit = 5000;
const variantKeyFor = (objectKey: string, width: number) => `variants/w${width}/${objectKey}`;
const modernVariantKeyFor = (objectKey: string, width: number) =>
  `variants/avif/w${width}/${objectKey}`;

const warmVariant = async ({
  env,
  format,
  objectKey,
  width,
}: {
  env: Env;
  format: "image/avif" | "image/jpeg";
  objectKey: string;
  width: number;
}) => {
  const quality = format === "image/avif" ? (width === 480 ? 78 : width === 900 ? 80 : 82) : 82;
  const params = new URLSearchParams({
    f: format === "image/avif" ? "auto" : "jpeg",
    ...(format === "image/avif" ? { v: "2" } : {}),
    w: String(width),
    q: String(quality),
  });
  const response = await env.IMAGE_SERVICE.fetch(
    new Request(`https://pbio.xyz/r2/${objectKey}?${params.toString()}`, {
      headers:
        format === "image/avif"
          ? { Accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8" }
          : undefined,
    }),
  );

  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Image cache warm returned ${response.status}`);
  }

  await response.arrayBuffer();
};

const parseLimit = (value: string | undefined, fallback: number) => {
  const parsed = Number(value ?? fallback);

  if (!Number.isInteger(parsed) || parsed < 0) {
    return fallback;
  }

  return parsed;
};

const clampLimit = (value: number, maximum: number) => Math.min(value, maximum);

const jsonResponse = (body: unknown, init?: ResponseInit) =>
  new Response(JSON.stringify(body, null, 2), {
    ...init,
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });

const constantTimeEquals = (left: string, right: string) => {
  const encoder = new TextEncoder();
  const leftBytes = encoder.encode(left);
  const rightBytes = encoder.encode(right);
  const length = Math.max(leftBytes.length, rightBytes.length);
  let diff = leftBytes.length ^ rightBytes.length;

  for (let index = 0; index < length; index += 1) {
    diff |= (leftBytes[index] ?? 0) ^ (rightBytes[index] ?? 0);
  }

  return diff === 0;
};

const getBearerToken = (request: Request) => {
  const authorization = request.headers.get("Authorization") ?? "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);

  return match?.[1];
};

const assertManualAuth = (request: Request, env: Env) => {
  if (!env.RECONCILE_TOKEN) {
    return false;
  }

  const token = getBearerToken(request);

  return token ? constantTimeEquals(token, env.RECONCILE_TOKEN) : false;
};

const sanitizeCursor = (cursor: Partial<ReconcileCursor> | undefined): ReconcileCursor => ({
  albumIndex: Math.max(0, Number.isInteger(cursor?.albumIndex) ? Number(cursor?.albumIndex) : 0),
  imageIndex: Math.max(0, Number.isInteger(cursor?.imageIndex) ? Number(cursor?.imageIndex) : 0),
  updatedAt: typeof cursor?.updatedAt === "string" ? cursor.updatedAt : new Date(0).toISOString(),
});

const loadCursor = async (env: Env) => {
  const object = await env.PHOTO_BUCKET.get(cursorKey);

  if (!object) {
    return sanitizeCursor(undefined);
  }

  return sanitizeCursor((await object.json()) as Partial<ReconcileCursor>);
};

const saveCursor = async (env: Env, cursor: ReconcileCursor) => {
  await env.PHOTO_BUCKET.put(cursorKey, JSON.stringify(cursor, null, 2), {
    httpMetadata: {
      cacheControl: "private, no-store",
      contentType: "application/json",
    },
  });
};

const listAlbumOriginalKeys = async ({
  env,
  limit,
  prefix,
}: {
  env: Env;
  limit: number;
  prefix: string;
}) => {
  const objectKeys: string[] = [];
  let cursor: string | undefined;
  let truncated = false;

  while (objectKeys.length < limit) {
    const remaining = limit - objectKeys.length;
    // eslint-disable-next-line no-await-in-loop
    const page = await env.PHOTO_BUCKET.list({
      cursor,
      limit: Math.min(remaining, 1000),
      prefix,
    });

    objectKeys.push(...page.objects.map((object) => object.key));

    if (!page.truncated || !page.cursor) {
      return {
        objectKeys,
        truncated: false,
      };
    }

    cursor = page.cursor;
  }

  truncated = true;

  return {
    objectKeys,
    truncated,
  };
};

const generateVariant = async ({
  env,
  objectKey,
  original,
  warm,
  width,
  format,
}: {
  env: Env;
  objectKey: string;
  original: R2ObjectBody;
  warm: boolean;
  width: number;
  format: "image/avif" | "image/jpeg";
}) => {
  const result = await env.IMAGES.input(original.body)
    .transform({
      fit: "scale-down",
      width,
    })
    .output({
      format,
      quality: variantQuality,
    });
  const response = result.response();

  if (!response.ok || !response.body) {
    throw new Error(`Cloudflare Images returned ${response.status}`);
  }

  const variantKey =
    format === "image/avif"
      ? modernVariantKeyFor(objectKey, width)
      : variantKeyFor(objectKey, width);

  await env.PHOTO_BUCKET.put(variantKey, response.body, {
    customMetadata: {
      generatedAt: new Date().toISOString(),
      sourceEtag: original.httpEtag,
      format,
      width: String(width),
    },
    httpMetadata: {
      cacheControl: "public, max-age=31536000, immutable",
      contentType: result.contentType(),
    },
  });

  if (!warm) {
    return;
  }

  try {
    await warmVariant({ env, format, objectKey, width });
  } catch (error) {
    console.warn(
      JSON.stringify({
        error: error instanceof Error ? error.message : "Unknown cache warm error",
        event: "image-cache-warm-failed",
        format,
        objectKey,
        width,
      }),
    );
  }
};

const reconcileAlbum = async ({
  album,
  auditConcurrency,
  dryRun,
  env,
  generationBudget,
  maxImages,
  previews,
  startImageIndex,
  sourceScanLimit,
}: {
  album: AlbumConfig;
  auditConcurrency: number;
  dryRun: boolean;
  env: Env;
  generationBudget: { remaining: number };
  maxImages: number;
  previews: AlbumPreviewMap;
  startImageIndex: number;
  sourceScanLimit: number;
}): Promise<AlbumReconcileResult> => {
  const result: AlbumReconcileResult = {
    auditedImages: 0,
    completedAlbum: true,
    generatedVariants: 0,
    manifestCriticalIssues: [],
    manifestWarnings: [],
    missingManifest: false,
    missingOriginals: [],
    missingVariants: 0,
    nextImageIndex: 0,
    sourceScanTruncated: false,
    sourceScannedOriginals: 0,
    staleCoverReferences: [],
    skippedVariants: 0,
    slug: album.slug,
    totalImages: 0,
    transformFailures: [],
    untrackedOriginals: [],
  };
  const sourceScan =
    sourceScanLimit > 0
      ? await listAlbumOriginalKeys({
          env,
          limit: sourceScanLimit,
          prefix: album.prefix,
        })
      : { objectKeys: [], truncated: false };

  result.sourceScannedOriginals = sourceScan.objectKeys.length;
  result.sourceScanTruncated = sourceScan.truncated;

  const manifestObject = await env.PHOTO_BUCKET.get(getAlbumManifestKey(album));

  if (!manifestObject) {
    result.missingManifest = true;
    result.untrackedOriginals = sourceScan.objectKeys;
    return result;
  }

  let value: unknown;
  try {
    value = await manifestObject.json();
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    result.manifestCriticalIssues.push("manifest is not valid JSON");
    return result;
  }
  const validation = validateAlbumManifest(value, album);

  result.manifestCriticalIssues = validation.criticalIssues;
  result.manifestWarnings = validation.warnings;

  if (!validation.manifest) {
    return result;
  }

  const manifest = validation.manifest;
  const manifestObjectKeys = new Set(manifest.images.map((image) => image.objectKey));
  const eagerObjectKeys = new Set(manifest.images.slice(0, 2).map((image) => image.objectKey));
  const coverConfig =
    album.listed === false
      ? getConfiguredAlbumPreview(album, env)
      : album.imageSlug
        ? previews[album.imageSlug]
        : undefined;
  const coverObjectKeys: string[] = [];

  result.untrackedOriginals = sourceScan.objectKeys.filter(
    (objectKey) => !manifestObjectKeys.has(objectKey),
  );

  if (coverConfig) {
    coverObjectKeys.push(coverConfig.cover.objectKey);

    for (const reference of coverConfig.featured) {
      coverObjectKeys.push(reference.objectKey);
    }
  }

  for (const objectKey of coverObjectKeys) {
    if (!manifestObjectKeys.has(objectKey)) {
      result.staleCoverReferences.push(objectKey);
    }
  }

  const startIndex = Math.min(startImageIndex, manifest.images.length);
  const images = manifest.images.slice(startIndex, startIndex + maxImages);
  const nextImageIndex = startIndex + images.length;

  result.auditedImages = images.length;
  result.completedAlbum = nextImageIndex >= manifest.images.length;
  result.nextImageIndex = result.completedAlbum ? 0 : nextImageIndex;
  result.totalImages = manifest.images.length;

  if (images.length === 0) {
    return result;
  }

  // Reuse positive matches only. A partial or disabled scan cannot prove absence.
  const listed = new Set(sourceScan.objectKeys);
  // Bound extra listings to one page per JPEG width, amortized over a sizeable slice.
  // AVIF is only audited for the few eager and cover images.
  const pageLimit = Math.min(sourceScanLimit, 1000);
  if (images.length >= 32 && manifest.images.length <= pageLimit) {
    await mapWithConcurrency([...preGeneratedImageWidths], auditConcurrency, async (width) => {
      const page = await env.PHOTO_BUCKET.list({
        prefix: variantKeyFor(album.prefix, width),
        limit: pageLimit,
      });
      for (const object of page.objects) listed.add(object.key);
    });
  }
  const exists = async (key: string) =>
    listed.has(key) || Boolean(await env.PHOTO_BUCKET.head(key));

  const audits = await mapWithConcurrency(
    images,
    auditConcurrency,
    async (image): Promise<ImageAudit> => {
      const isCriticalImage =
        eagerObjectKeys.has(image.objectKey) || coverObjectKeys.includes(image.objectKey);
      const [originalHead, ...variantHeads] = await Promise.all([
        exists(image.objectKey),
        ...preGeneratedImageWidths.map((width) => exists(variantKeyFor(image.objectKey, width))),
        ...(isCriticalImage
          ? preGeneratedModernImageWidths.map((width) =>
              exists(modernVariantKeyFor(image.objectKey, width)),
            )
          : []),
      ]);
      const jpegVariantHeads = variantHeads.slice(0, preGeneratedImageWidths.length);
      const avifVariantHeads = variantHeads.slice(preGeneratedImageWidths.length);

      return {
        image,
        missingAvifWidths: isCriticalImage
          ? preGeneratedModernImageWidths.filter((_width, index) => !avifVariantHeads[index])
          : [],
        missingWidths: preGeneratedImageWidths.filter((_width, index) => !jpegVariantHeads[index]),
        originalExists: originalHead,
      };
    },
  );
  const missingVariantJobs = [];

  for (const audit of audits) {
    if (!audit.originalExists) {
      result.missingOriginals.push(audit.image.objectKey);
      result.missingVariants += audit.missingWidths.length + audit.missingAvifWidths.length;
      continue;
    }

    result.missingVariants += audit.missingWidths.length + audit.missingAvifWidths.length;

    for (const width of audit.missingWidths) {
      missingVariantJobs.push({
        format: "image/jpeg" as const,
        image: audit.image,
        width,
      });
    }

    for (const width of audit.missingAvifWidths) {
      missingVariantJobs.push({
        format: "image/avif" as const,
        image: audit.image,
        width,
      });
    }
  }

  const initialJobs = missingVariantJobs.length;
  let failedImage: ManifestImage | undefined;
  for (const [index, job] of missingVariantJobs.entries()) {
    if (dryRun || generationBudget.remaining <= 0) {
      result.skippedVariants += 1;
      continue;
    }

    // Widths are grouped by image. Give later images a turn before trying
    // another width of a failed source. Requeued jobs cannot be deferred twice.
    if (index < initialJobs && job.image === failedImage) {
      missingVariantJobs.push(job);
      continue;
    }

    generationBudget.remaining -= 1;

    try {
      // eslint-disable-next-line no-await-in-loop
      const original = await env.PHOTO_BUCKET.get(job.image.objectKey);

      if (!original) {
        failedImage = job.image;
        result.missingOriginals.push(job.image.objectKey);
        result.skippedVariants += 1;
        continue;
      }

      // eslint-disable-next-line no-await-in-loop
      await generateVariant({
        env,
        objectKey: job.image.objectKey,
        original,
        warm: album.listed !== false && album.visibility === "public",
        width: job.width,
        format: job.format,
      });
      result.generatedVariants += 1;
    } catch (error) {
      failedImage = job.image;
      result.transformFailures.push({
        error: error instanceof Error ? error.message : "Unknown transform error",
        format: job.format,
        objectKey: job.image.objectKey,
        width: job.width,
      });
    }
  }

  return result;
};

const reconcileAlbums = async ({
  dryRun = false,
  env,
  limit,
  maxImages,
  resetCursor = false,
}: {
  dryRun?: boolean;
  env: Env;
  limit: number;
  maxImages: number;
  resetCursor?: boolean;
}) => {
  // Reconcile shared originals and variants once, under their owning album.
  const albumEntries = getRuntimeAlbums(env).filter((album) => !album.isSelection);
  const currentCursor = dryRun || resetCursor ? sanitizeCursor(undefined) : await loadCursor(env);
  let albumIndex = Math.min(currentCursor.albumIndex, albumEntries.length - 1);
  let imageIndex = currentCursor.imageIndex;
  let remainingImages = maxImages;
  const generationBudget = { remaining: limit };
  const auditConcurrency = clampLimit(parseLimit(env.AUDIT_CONCURRENCY, 24), maxAuditConcurrency);
  const sourceScanLimit = clampLimit(parseLimit(env.SOURCE_SCAN_LIMIT, 1000), maxSourceScanLimit);
  const startedAt = new Date().toISOString();
  const results: AlbumReconcileResult[] = [];
  const previews = await loadAlbumPreviews(env.PHOTO_BUCKET);

  while (remainingImages > 0 && albumIndex < albumEntries.length) {
    const album = albumEntries[albumIndex];
    // Keep albums sequential so the per-run generation budget and transform pressure stay bounded.
    // eslint-disable-next-line no-await-in-loop
    const result = await reconcileAlbum({
      album,
      auditConcurrency,
      dryRun,
      env,
      generationBudget,
      maxImages: remainingImages,
      previews,
      sourceScanLimit,
      startImageIndex: imageIndex,
    });

    results.push(result);
    remainingImages -= result.auditedImages;

    if (result.completedAlbum) {
      albumIndex += 1;
      imageIndex = 0;
      continue;
    }

    imageIndex = result.nextImageIndex;
    break;
  }

  const completedPass = albumIndex >= albumEntries.length;
  const nextCursor = {
    albumIndex: completedPass ? 0 : albumIndex,
    imageIndex: completedPass ? 0 : imageIndex,
    updatedAt: new Date().toISOString(),
  };

  if (!dryRun) {
    await saveCursor(env, nextCursor);
  }

  const summary = results.reduce(
    (totals, result) => ({
      auditedImages: totals.auditedImages + result.auditedImages,
      generatedVariants: totals.generatedVariants + result.generatedVariants,
      missingManifests: totals.missingManifests + (result.missingManifest ? 1 : 0),
      missingOriginals: totals.missingOriginals + result.missingOriginals.length,
      missingVariants: totals.missingVariants + result.missingVariants,
      sourceScanTruncatedAlbums:
        totals.sourceScanTruncatedAlbums + (result.sourceScanTruncated ? 1 : 0),
      sourceScannedOriginals: totals.sourceScannedOriginals + result.sourceScannedOriginals,
      staleCoverReferences: totals.staleCoverReferences + result.staleCoverReferences.length,
      staleManifests:
        totals.staleManifests +
        (result.manifestCriticalIssues.length > 0 || result.manifestWarnings.length > 0 ? 1 : 0),
      skippedVariants: totals.skippedVariants + result.skippedVariants,
      transformFailures: totals.transformFailures + result.transformFailures.length,
      untrackedOriginals: totals.untrackedOriginals + result.untrackedOriginals.length,
    }),
    {
      auditedImages: 0,
      generatedVariants: 0,
      missingManifests: 0,
      missingOriginals: 0,
      missingVariants: 0,
      sourceScanTruncatedAlbums: 0,
      sourceScannedOriginals: 0,
      staleCoverReferences: 0,
      staleManifests: 0,
      skippedVariants: 0,
      transformFailures: 0,
      untrackedOriginals: 0,
    },
  );

  return {
    completedPass,
    currentCursor,
    dryRun,
    finishedAt: new Date().toISOString(),
    limit,
    maxImages,
    nextCursor,
    results,
    sourceScanLimit,
    startedAt,
    summary,
  };
};

export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return jsonResponse({ status: "ok" });
    }

    if (url.pathname !== "/reconcile") {
      return new Response("Not found", { status: 404 });
    }

    if (!assertManualAuth(request, env)) {
      return new Response("Not found", {
        status: 404,
        headers: {
          "Cache-Control": "private, no-store",
        },
      });
    }

    const limit = clampLimit(
      parseLimit(url.searchParams.get("limit") ?? undefined, 25),
      maxGenerationLimit,
    );
    const maxImages = clampLimit(
      parseLimit(url.searchParams.get("maxImages") ?? undefined, 180),
      maxImagesPerRun,
    );
    const dryRun = url.searchParams.get("dryRun") === "true";
    const resetCursor = url.searchParams.get("resetCursor") === "true";

    return jsonResponse(await reconcileAlbums({ dryRun, env, limit, maxImages, resetCursor }));
  },
  async scheduled(_event: ScheduledEvent, env: Env) {
    const limit = clampLimit(parseLimit(env.VARIANT_GENERATION_LIMIT, 25), maxGenerationLimit);
    const maxImages = clampLimit(parseLimit(env.MAX_IMAGES_PER_RUN, 180), maxImagesPerRun);
    const result = await reconcileAlbums({ env, limit, maxImages });

    console.log(
      JSON.stringify({
        event: "album-reconcile",
        completedPass: result.completedPass,
        summary: result.summary,
      }),
    );
  },
};
