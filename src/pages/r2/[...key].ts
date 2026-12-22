import type { APIRoute } from "astro";
import { siteEnv } from "../../lib/cloudflare-env";
import { resolveImageRequest, variantKeyFor, jpegFallbackResponse } from "@shared/images/request";
import { r2ObjectResponse } from "@shared/r2/responses";

const proxyDerivative = async ({
  imageService,
  imageWorkerOrigin,
  key,
  request,
}: {
  imageService?: Fetcher;
  imageWorkerOrigin: string;
  key: string;
  request: Request;
}) => {
  const sourceUrl = new URL(request.url);
  const proxyUrl = new URL(`/r2/${key}`, imageWorkerOrigin);

  proxyUrl.search = sourceUrl.search;

  const fetcher = imageService ? imageService.fetch.bind(imageService) : fetch;

  return fetcher(proxyUrl, {
    headers: {
      Accept: request.headers.get("Accept") ?? "image/avif,image/webp,image/*,*/*;q=0.8",
      Cookie: request.headers.get("Cookie") ?? "",
    },
  });
};

export const GET: APIRoute = async ({ locals, params, request }) => {
  const ctx = (locals as { cfContext?: ExecutionContext }).cfContext;
  const resolved = await resolveImageRequest(params.key, request, siteEnv, ctx);
  if (resolved instanceof Response) return resolved;
  const { bucket, key, storageKey, cacheControl, derivativeOptions } = resolved;
  const imageWorkerOrigin = siteEnv.IMAGE_WORKER_ORIGIN;
  const variant =
    !derivativeOptions.requestedFormat || derivativeOptions.requestedFormat === "jpeg"
      ? await bucket.get(variantKeyFor(storageKey, derivativeOptions.width))
      : undefined;

  if (variant) {
    return r2ObjectResponse({
      cacheControl,
      contentType: "image/jpeg",
      object: variant,
    });
  }

  if (!imageWorkerOrigin) {
    return new Response("Image transformer unavailable", {
      status: 503,
      headers: {
        "Cache-Control": "private, no-store",
      },
    });
  }

  const transformed = await proxyDerivative({
    imageService: siteEnv.IMAGE_SERVICE,
    imageWorkerOrigin,
    key,
    request,
  });

  if (transformed.ok) {
    if (cacheControl.startsWith("public")) {
      return transformed;
    }

    const headers = new Headers(transformed.headers);
    headers.set("Cache-Control", cacheControl);
    headers.set("Cloudflare-CDN-Cache-Control", cacheControl);
    headers.set("CDN-Cache-Control", cacheControl);
    return new Response(transformed.body, {
      headers,
      status: transformed.status,
      statusText: transformed.statusText,
    });
  }

  const fallback = await bucket.get(variantKeyFor(storageKey, derivativeOptions.width));

  return fallback
    ? jpegFallbackResponse(fallback, cacheControl, derivativeOptions.requestedFormat)
    : transformed;
};
