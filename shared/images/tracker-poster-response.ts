import { trackerPosters } from "../../config/tracker-posters";
import { getR2ObjectForRequest, r2ObjectResponse } from "../r2/responses";
import {
  isTrackerPosterWidth,
  trackerPosterBaseWidth,
  trackerPosterCacheControl,
  trackerPosterVariantKey,
  type TrackerPosterFormat,
} from "./tracker-poster-keys";

// Tracker posters are public, content-hashed and allowlisted by the committed poster map. Any key in
// the `tracker/` namespace that is not in the map fails closed, exactly like non-manifest album keys.
const allowedTrackerPosterKeys = new Set(Object.values(trackerPosters).map(({ key }) => key));
const cacheName = "pbio-tracker-posters-v1";

export const isTrackerNamespaceKey = (key: string) => key.startsWith("tracker/");
export const isAllowedTrackerPosterKey = (key: string) => allowedTrackerPosterKeys.has(key);

const errorResponse = (status: 400 | 404, body: string) =>
  new Response(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
    },
  });

// RFC 9110 qvalue: 0-1 with at most three decimals. Ranges with a malformed q are ignored.
const qvaluePattern = /^(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/;

const parseAccept = (accept: string) => {
  const ranges = new Map<string, number>();

  for (const part of accept.split(",")) {
    const [rawType = "", ...params] = part.split(";");
    const type = rawType.trim().toLowerCase();
    let q = 1;
    let valid = type.length > 0;

    for (const param of params) {
      const [name = "", value = ""] = param.split("=").map((item) => item.trim());

      if (name.toLowerCase() === "q") {
        valid &&= qvaluePattern.test(value);
        q = Number(value);
      }
    }

    // If a media range repeats, its first occurrence wins.
    if (valid && !ranges.has(type)) {
      ranges.set(type, q);
    }
  }

  return ranges;
};

// Every browser that renders the tracker accepts WebP, so it is the negotiated floor. AVIF needs an
// explicit `image/avif` range with q > 0 that is not less preferred than WebP; wildcards never
// promote to AVIF because older Safari sends `image/*` without being able to decode it.
export const negotiateTrackerPosterFormat = (accept: string | null): TrackerPosterFormat => {
  const ranges = parseAccept(accept ?? "");
  const avif = ranges.get("image/avif") ?? 0;
  const webp = ranges.get("image/webp") ?? ranges.get("image/*") ?? ranges.get("*/*") ?? 0;

  return avif > 0 && avif >= webp ? "avif" : "webp";
};

const resolveFormat = (
  request: Request,
  requestedFormat: string | null,
): TrackerPosterFormat | "unsupported" => {
  if (!requestedFormat || requestedFormat === "webp") {
    return "webp";
  }

  if (requestedFormat === "avif") {
    return "avif";
  }

  if (requestedFormat !== "auto") {
    return "unsupported";
  }

  return negotiateTrackerPosterFormat(request.headers.get("Accept"));
};

const resolveOptions = (request: Request) => {
  const url = new URL(request.url);
  const width = url.searchParams.has("w")
    ? Number(url.searchParams.get("w"))
    : trackerPosterBaseWidth;
  const requestedFormat = url.searchParams.get("f");
  const format = resolveFormat(request, requestedFormat);

  if (!Number.isInteger(width) || !isTrackerPosterWidth(width) || format === "unsupported") {
    return undefined;
  }

  return { format, negotiated: requestedFormat === "auto", width };
};

const withPosterHeaders = (
  response: Response,
  { format, negotiated }: { format: TrackerPosterFormat; negotiated: boolean },
  cacheStatus?: "HIT" | "MISS",
) => {
  const headers = new Headers(response.headers);

  headers.set("Cache-Control", trackerPosterCacheControl);
  headers.set("X-Content-Type-Options", "nosniff");
  if (response.status !== 304) {
    headers.set("Content-Type", `image/${format}`);
  }
  if (negotiated) {
    headers.set("Vary", "Accept");
  }
  if (cacheStatus) {
    headers.set("X-Pbio-Image-Cache", cacheStatus);
  }

  return new Response(response.body, {
    headers,
    status: response.status,
    statusText: response.statusText,
  });
};

const openCache = async () => {
  try {
    return typeof caches === "undefined" ? undefined : await caches.open(cacheName);
  } catch {
    return undefined;
  }
};

export const trackerPosterResponse = async ({
  bucket,
  key,
  request,
  waitUntil,
}: {
  bucket: R2Bucket;
  key: string;
  request: Request;
  waitUntil?: (promise: Promise<unknown>) => void;
}) => {
  if (!isAllowedTrackerPosterKey(key)) {
    return errorResponse(404, "Not found");
  }

  const options = resolveOptions(request);

  if (!options) {
    return errorResponse(400, "Unsupported tracker poster width or format");
  }

  const variantKey = trackerPosterVariantKey(key, options.width, options.format);
  // Range/conditional requests go straight to R2 so partial and 304 semantics stay exact.
  const cacheable =
    request.method === "GET" &&
    !request.headers.has("Range") &&
    !request.headers.has("If-None-Match") &&
    !request.headers.has("If-Match");
  const cache = cacheable ? await openCache() : undefined;
  // The stored variant key already encodes width and format, so Accept never needs to vary here.
  const cacheKey = new Request(`https://pbio.xyz/__pbio-tracker-poster-cache/${variantKey}`);

  if (cache) {
    const cached = await cache.match(cacheKey);

    if (cached) {
      return withPosterHeaders(cached, options, "HIT");
    }
  }

  const object = await getR2ObjectForRequest(bucket, variantKey, request);

  if (!object) {
    return errorResponse(404, "Not found");
  }

  const response = withPosterHeaders(
    r2ObjectResponse({
      cacheControl: trackerPosterCacheControl,
      contentType: `image/${options.format}`,
      object,
    }),
    options,
    cache ? "MISS" : undefined,
  );

  if (cache && waitUntil && response.status === 200) {
    const copy = response.clone();
    const headers = new Headers(copy.headers);

    headers.delete("Vary");
    headers.delete("X-Pbio-Image-Cache");
    waitUntil(
      cache
        .put(cacheKey, new Response(copy.body, { headers, status: 200 }))
        .catch((error: unknown) => {
          console.error(
            JSON.stringify({
              error: error instanceof Error ? error.message : String(error),
              key: variantKey,
              message: "Failed to cache tracker poster",
            }),
          );
        }),
    );
  }

  return response;
};
