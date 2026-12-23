import { fullscreenWidth, preGeneratedModernImageWidths } from "../../shared/images/variants";
import { r2ObjectResponse } from "../../shared/r2/responses";
import type { AlbumConfigEnv } from "../../shared/albums/config";
import {
  type ImageFormat,
  resolveImageRequest,
  notFoundResponse,
  variantKeyFor,
  jpegFallbackResponse,
} from "../../shared/images/request";

export type Env = AlbumConfigEnv & {
  IMAGES: ImagesBinding;
  PHOTO_BUCKET: R2Bucket;
};

const modernVariantKeyFor = (key: string, width: number) => `variants/avif/w${width}/${key}`;
const derivativeCacheRequest = (
  key: string,
  options: { format: ImageFormat; quality: number; width: number; requestedFormat: string | null },
) => {
  const url = new URL(`https://pbio.xyz/__pbio-image-cache/${key}`);

  url.searchParams.set("format", options.format);
  url.searchParams.set("q", String(options.quality));
  url.searchParams.set("w", String(options.width));
  // Only negotiated fullscreen requests can return a smaller preview.
  if (options.width === fullscreenWidth && options.requestedFormat === "auto") {
    url.searchParams.set("f", "auto");
  }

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

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url);
    const key = url.pathname.replace(/^\/r2\//, "");

    const resolved = await resolveImageRequest(key, request, env, ctx);
    if (resolved instanceof Response) return resolved;
    const { storageKey, cacheControl, derivativeOptions } = resolved;
    const derivativeCacheKey = derivativeCacheRequest(key, derivativeOptions);
    const derivativeCache = await caches.open("pbio-image-derivatives-v2");

    if (derivativeCache && derivativeCacheKey) {
      const cachedDerivative = await derivativeCache.match(derivativeCacheKey);

      if (cachedDerivative) {
        return derivativeResponse(cachedDerivative, cacheControl, "HIT");
      }
    }

    // Oversized originals have a local JPEG at this width. Read it before opening the original.
    const fullscreen = derivativeOptions.width === fullscreenWidth;
    const storedJpeg =
      fullscreen ||
      (derivativeOptions.format === "image/jpeg" && derivativeOptions.requestedFormat !== "auto");
    const storedVariantKey = storedJpeg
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
        contentType: storedJpeg ? "image/jpeg" : derivativeOptions.format,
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
      // Only negotiated responses have a short-lived fallback cache policy.
      if (fullscreen && derivativeOptions.requestedFormat !== "auto") return notFoundResponse();

      const fallbackObject = await env.PHOTO_BUCKET.get(
        variantKeyFor(storageKey, fullscreen ? 1400 : derivativeOptions.width),
      );

      if (!fallbackObject) {
        return notFoundResponse();
      }

      const response = jpegFallbackResponse(
        fallbackObject,
        cacheControl,
        derivativeOptions.requestedFormat,
      );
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
      !resolved.isSelection &&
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
