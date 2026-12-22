import { isAllowedImageWidth, preGeneratedModernImageWidths } from "../../shared/images/variants";
import { getR2ObjectForRequest, r2ObjectResponse } from "../../shared/r2/responses";
import { getAlbumAssetAccess, getAlbumAssetByObjectKey } from "../../shared/albums/access";
import type { AlbumConfigEnv } from "../../shared/albums/config";
import {
  isTrackerNamespaceKey,
  trackerPosterResponse,
} from "../../shared/images/tracker-poster-response";

export type Env = AlbumConfigEnv & {
  IMAGES: ImagesBinding;
  PHOTO_BUCKET: R2Bucket;
};

type ImageFormat = "image/avif" | "image/jpeg" | "image/webp";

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

const variantKeyFor = (key: string, width: number) => `variants/w${width}/${key}`;
const modernVariantKeyFor = (key: string, width: number) => `variants/avif/w${width}/${key}`;
const derivativeCacheRequest = (
  key: string,
  options: { format: ImageFormat; quality: number; width: number },
) => {
  const url = new URL(`https://pbio.xyz/__pbio-image-cache/${key}`);

  url.searchParams.set("format", options.format);
  url.searchParams.set("q", String(options.quality));
  url.searchParams.set("w", String(options.width));

  return new Request(url);
};

const derivativeResponse = (
  response: Response,
  cacheControl: string,
  cacheStatus: "HIT" | "MISS",
) => {
  const headers = new Headers(response.headers);

  if (cacheControl.startsWith("private")) {
    headers.set("Cache-Control", cacheControl);
    headers.set("Cloudflare-CDN-Cache-Control", "private, no-store");
    headers.set("X-Pbio-Private-Cache", cacheStatus);
  }
  headers.set("X-Pbio-Image-Cache", cacheStatus);

  return new Response(response.body, {
    headers,
    status: response.status,
    statusText: response.statusText,
  });
};

const cacheDerivative = (
  cache: Cache | undefined,
  cacheKey: Request | undefined,
  response: Response,
  cacheControl: string,
  ctx: ExecutionContext,
) => {
  if (!cache || !cacheKey || !response.ok || response.status !== 200) {
    return response;
  }

  const cacheableResponse = response.clone();
  const cacheableHeaders = new Headers(cacheableResponse.headers);

  // Cache API is consulted only after current access checks. Keep fallback JPEGs short-lived.
  cacheableHeaders.set(
    "Cache-Control",
    response.headers.has("X-Pbio-Image-Fallback")
      ? "public, max-age=60"
      : cacheControl.startsWith("private")
        ? "public, max-age=31536000, immutable"
        : cacheControl,
  );
  cacheableHeaders.delete("Cloudflare-CDN-Cache-Control");
  cacheableHeaders.delete("X-Pbio-Private-Cache");

  ctx.waitUntil(
    cache
      .put(
        cacheKey,
        new Response(cacheableResponse.body, {
          headers: cacheableHeaders,
          status: cacheableResponse.status,
          statusText: cacheableResponse.statusText,
        }),
      )
      .catch((error: unknown) => {
        console.error(
          JSON.stringify({
            error: error instanceof Error ? error.message : String(error),
            key: cacheKey.url,
            message: "Failed to cache image derivative",
          }),
        );
      }),
  );

  return derivativeResponse(response, cacheControl, "MISS");
};

const notFoundResponse = () =>
  new Response("Not found", {
    status: 404,
    headers: {
      "Cache-Control": "private, no-store",
    },
  });

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url);
    const key = url.pathname.replace(/^\/r2\//, "");

    if (key && !key.includes("..") && isTrackerNamespaceKey(key)) {
      return trackerPosterResponse({
        bucket: env.PHOTO_BUCKET,
        key,
        request,
        waitUntil: (promise) => ctx.waitUntil(promise),
      });
    }

    if (!key || key.includes("..") || !key.startsWith("albums/")) {
      return notFoundResponse();
    }

    const asset = await getAlbumAssetByObjectKey(key, env.PHOTO_BUCKET, env);

    if (!asset) {
      return notFoundResponse();
    }

    const access = await getAlbumAssetAccess(asset, request, env, env.PHOTO_BUCKET);

    if (!access.canRead) {
      return notFoundResponse();
    }

    const derivativeOptions = getDerivativeOptions(request);

    if (derivativeOptions === "unsupported") {
      return new Response("Unsupported image width", {
        status: 400,
        headers: {
          "Cache-Control": "private, no-store",
        },
      });
    }

    const { cacheControl } = access;
    const { storageKey } = asset;

    if (!derivativeOptions) {
      const object = await getR2ObjectForRequest(env.PHOTO_BUCKET, storageKey, request);

      if (!object) {
        return notFoundResponse();
      }

      return r2ObjectResponse({
        cacheControl,
        contentType: "image/jpeg",
        object,
      });
    }

    const derivativeCacheKey = derivativeCacheRequest(key, derivativeOptions);
    const derivativeCache = await caches.open("pbio-image-derivatives-v2");

    if (derivativeCache && derivativeCacheKey) {
      const cachedDerivative = await derivativeCache.match(derivativeCacheKey);

      if (cachedDerivative) {
        return derivativeResponse(cachedDerivative, cacheControl, "HIT");
      }
    }

    const storedVariantKey =
      derivativeOptions.format === "image/jpeg" && derivativeOptions.requestedFormat !== "auto"
        ? variantKeyFor(storageKey, derivativeOptions.width)
        : derivativeOptions.format === "image/avif" &&
            preGeneratedModernImageWidths.includes(
              derivativeOptions.width as (typeof preGeneratedModernImageWidths)[number],
            )
          ? modernVariantKeyFor(storageKey, derivativeOptions.width)
          : undefined;
    const variant = storedVariantKey ? await env.PHOTO_BUCKET.get(storedVariantKey) : undefined;

    if (variant) {
      const response = r2ObjectResponse({
        cacheControl,
        contentType: derivativeOptions.format,
        object: variant,
      });

      if (derivativeOptions.requestedFormat === "auto") {
        response.headers.set("Vary", "Accept");
      }

      return cacheDerivative(derivativeCache, derivativeCacheKey, response, cacheControl, ctx);
    }

    const object = await env.PHOTO_BUCKET.get(storageKey);

    if (!object) {
      return notFoundResponse();
    }

    const jpegFallback = async () => {
      const fallbackObject = await env.PHOTO_BUCKET.get(
        variantKeyFor(storageKey, derivativeOptions.width),
      );

      if (!fallbackObject) {
        return notFoundResponse();
      }

      const response = r2ObjectResponse({
        cacheControl,
        contentType: "image/jpeg",
        object: fallbackObject,
      });

      if (derivativeOptions.requestedFormat === "auto") {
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

      return cacheDerivative(derivativeCache, derivativeCacheKey, response, cacheControl, ctx);
    };

    let transformed: Response;
    let transformedBody: ArrayBuffer;
    let transformedContentType: string;

    try {
      const result = await env.IMAGES.input(object.body)
        .transform({
          fit: "scale-down",
          width: derivativeOptions.width,
        })
        .output({
          format: derivativeOptions.format,
          quality: derivativeOptions.quality,
        });
      transformed = result.response();
      transformedContentType = result.contentType();

      if (!transformed.ok) {
        return jpegFallback();
      }

      // Cloudflare Images may surface a transform failure while its body is being consumed rather
      // than while response() is created. Buffer only this cold-generation path so that failure is
      // still caught and the visitor receives the stored JPEG fallback instead of a bare 503.
      transformedBody = await transformed.arrayBuffer();
    } catch {
      return jpegFallback();
    }

    const headers = new Headers(transformed.headers);

    headers.set("Cache-Control", cacheControl);
    headers.set("Content-Type", transformedContentType);
    if (derivativeOptions.requestedFormat === "auto") {
      headers.set("Vary", "Accept");
    }
    headers.set(
      "ETag",
      `"${object.httpEtag.replaceAll('"', "")}-${derivativeOptions.width}-${derivativeOptions.quality}-${transformedContentType.replace("image/", "")}"`,
    );

    const response = new Response(transformedBody, {
      headers,
      status: transformed.status,
      statusText: transformed.statusText,
    });

    const shouldPersistModernVariant =
      !asset.album.isSelection &&
      response.ok &&
      derivativeOptions.format === "image/avif" &&
      transformedContentType === "image/avif" &&
      preGeneratedModernImageWidths.includes(
        derivativeOptions.width as (typeof preGeneratedModernImageWidths)[number],
      );

    if (shouldPersistModernVariant) {
      ctx.waitUntil(
        env.PHOTO_BUCKET.put(
          modernVariantKeyFor(storageKey, derivativeOptions.width),
          transformedBody,
          {
            customMetadata: {
              format: transformedContentType,
              generatedAt: new Date().toISOString(),
              sourceEtag: object.httpEtag,
              width: String(derivativeOptions.width),
            },
            httpMetadata: {
              cacheControl: "public, max-age=31536000, immutable",
              contentType: transformedContentType,
            },
          },
        ).catch((error: unknown) => {
          console.error(
            JSON.stringify({
              error: error instanceof Error ? error.message : String(error),
              key,
              message: "Failed to persist transformed image variant",
              width: derivativeOptions.width,
            }),
          );
        }),
      );
    }

    return cacheDerivative(derivativeCache, derivativeCacheKey, response, cacheControl, ctx);
  },
};
