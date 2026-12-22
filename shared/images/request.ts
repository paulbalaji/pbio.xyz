import { getAlbumAssetAccess, getAlbumAssetByObjectKey } from "../albums/access";
import type { AlbumConfigEnv } from "../albums/config";
import { getR2ObjectForRequest, r2ObjectResponse } from "../r2/responses";
import { isTrackerNamespaceKey, trackerPosterResponse } from "./tracker-poster-response";
import { isAllowedImageWidth } from "./variants";

export type ImageFormat = "image/avif" | "image/jpeg" | "image/webp";

const resolveImageFormat = (
  request: Request,
  requestedFormat: string | null,
): ImageFormat | "unsupported" => {
  if (requestedFormat && !["auto", "avif", "jpeg", "webp"].includes(requestedFormat)) {
    return "unsupported";
  }

  if (requestedFormat === "avif") {
    return "image/avif";
  }

  if (requestedFormat === "webp") {
    return "image/webp";
  }

  if (requestedFormat === "jpeg" || !requestedFormat) {
    return "image/jpeg";
  }

  const accept = request.headers.get("Accept") ?? "";

  if (accept.includes("image/avif")) {
    return "image/avif";
  }

  return accept.includes("image/webp") ? "image/webp" : "image/jpeg";
};

const getDerivativeOptions = (request: Request) => {
  const url = new URL(request.url);

  if (!url.searchParams.has("w")) {
    return undefined;
  }

  const width = Number(url.searchParams.get("w"));
  const quality = Number(url.searchParams.get("q") ?? 82);
  const requestedFormat = url.searchParams.get("f");
  const format = resolveImageFormat(request, requestedFormat);

  if (!Number.isFinite(width) || format === "unsupported") {
    return "unsupported";
  }

  const roundedWidth = Math.round(width);

  if (!isAllowedImageWidth(roundedWidth)) {
    return "unsupported";
  }

  return {
    width: roundedWidth,
    quality: Math.min(Math.max(Number.isFinite(quality) ? Math.round(quality) : 82, 40), 92),
    format,
    requestedFormat,
  };
};

export const variantKeyFor = (key: string, width: number) => `variants/w${width}/${key}`;

const errorResponse = (status: number, body: string) =>
  new Response(body, { status, headers: { "Cache-Control": "private, no-store" } });
export const notFoundResponse = () => errorResponse(404, "Not found");

// Both routes serve originals and posters here. Only authorised derivatives
// continue to the site's proxy or the image Worker's transform cache.
export const resolveImageRequest = async (
  key: string | undefined,
  request: Request,
  env: AlbumConfigEnv & { PHOTO_BUCKET?: R2Bucket },
  ctx?: ExecutionContext,
) => {
  if (!key || key.includes("..")) return notFoundResponse();
  const poster = isTrackerNamespaceKey(key);
  if (!poster && !key.startsWith("albums/")) return notFoundResponse();
  const bucket = env.PHOTO_BUCKET;
  if (!bucket) return errorResponse(503, "Image bucket unavailable");
  if (poster) {
    return trackerPosterResponse({
      bucket,
      key,
      request,
      waitUntil: ctx ? (promise) => ctx.waitUntil(promise) : undefined,
    });
  }

  const asset = await getAlbumAssetByObjectKey(key, bucket, env);
  if (!asset) return notFoundResponse();
  const { canRead, cacheControl } = await getAlbumAssetAccess(asset, request, env, bucket);
  if (!canRead) return notFoundResponse();

  const { storageKey } = asset;
  const derivativeOptions = getDerivativeOptions(request);
  if (derivativeOptions === "unsupported") return errorResponse(400, "Unsupported image width");
  if (derivativeOptions)
    return {
      bucket,
      key,
      storageKey,
      cacheControl,
      derivativeOptions,
      isSelection: asset.album.isSelection,
    };

  const object = await getR2ObjectForRequest(bucket, storageKey, request);
  if (!object) return notFoundResponse();
  return r2ObjectResponse({ cacheControl, contentType: "image/jpeg", object });
};

export const jpegFallbackResponse = (
  object: R2ObjectBody,
  cacheControl: string,
  requestedFormat: string | null,
) => {
  const response = r2ObjectResponse({ cacheControl, contentType: "image/jpeg", object });
  if (requestedFormat === "auto") {
    response.headers.set("Vary", "Accept");

    if (cacheControl.startsWith("public")) {
      response.headers.set("Cache-Control", "public, max-age=3600");
      response.headers.set(
        "Cloudflare-CDN-Cache-Control",
        "public, max-age=60, stale-while-revalidate=240",
      );
    }

    response.headers.set("X-Pbio-Image-Fallback", "jpeg");
  }

  return response;
};
