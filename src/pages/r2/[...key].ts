import type { APIRoute } from "astro";
import { siteEnv } from "../../lib/cloudflare-env";
import { getAlbumAssetAccess, getAlbumAssetByObjectKey } from "@shared/albums/access";
import {
  isTrackerNamespaceKey,
  trackerPosterResponse,
} from "@shared/images/tracker-poster-response";
import { isAllowedImageWidth } from "@shared/images/variants";
import { getR2ObjectForRequest, r2ObjectResponse } from "@shared/r2/responses";

const getDerivativeOptions = (request: Request) => {
  const url = new URL(request.url);

  if (!url.searchParams.has("w")) {
    return undefined;
  }

  const width = Number(url.searchParams.get("w"));
  const quality = Number(url.searchParams.get("q") ?? 82);
  const format = url.searchParams.get("f");

  if (!Number.isFinite(width) || (format && !["auto", "avif", "jpeg", "webp"].includes(format))) {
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
  };
};

const variantKeyFor = (key: string, width: number) => `variants/w${width}/${key}`;
const notFoundResponse = () =>
  new Response("Not found", {
    status: 404,
    headers: {
      "Cache-Control": "private, no-store",
    },
  });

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
  const key = params.key;

  if (key && !key.includes("..") && isTrackerNamespaceKey(key)) {
    // Tracker posters are pre-generated in R2, so serve them here rather than proxying to the
    // image Worker (which applies the identical allowlist on pbio.xyz/r2/*).
    if (!siteEnv.PHOTO_BUCKET) {
      return new Response("Image bucket unavailable", {
        status: 503,
        headers: {
          "Cache-Control": "private, no-store",
        },
      });
    }

    const cfContext = (locals as { cfContext?: ExecutionContext }).cfContext;

    return trackerPosterResponse({
      bucket: siteEnv.PHOTO_BUCKET,
      key,
      request,
      waitUntil: cfContext ? (promise) => cfContext.waitUntil(promise) : undefined,
    });
  }

  if (!key || key.includes("..") || !key.startsWith("albums/")) {
    return notFoundResponse();
  }

  const bucket = siteEnv.PHOTO_BUCKET;
  const imageWorkerOrigin = siteEnv.IMAGE_WORKER_ORIGIN;

  if (!bucket) {
    return new Response("Image bucket unavailable", {
      status: 503,
      headers: {
        "Cache-Control": "private, no-store",
      },
    });
  }

  const asset = await getAlbumAssetByObjectKey(key, bucket, siteEnv);

  if (!asset) {
    return notFoundResponse();
  }

  const access = await getAlbumAssetAccess(asset, request, siteEnv, bucket);

  if (!access.canRead) {
    return notFoundResponse();
  }

  const { cacheControl } = access;
  const { storageKey } = asset;
  const derivativeOptions = getDerivativeOptions(request);

  if (derivativeOptions === "unsupported") {
    return new Response("Unsupported image width", {
      status: 400,
      headers: {
        "Cache-Control": "private, no-store",
      },
    });
  }

  if (derivativeOptions) {
    const variant =
      !derivativeOptions.format || derivativeOptions.format === "jpeg"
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

    if (fallback) {
      const response = r2ObjectResponse({
        cacheControl,
        contentType: "image/jpeg",
        object: fallback,
      });

      if (derivativeOptions.format === "auto") {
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
    }

    return transformed;
  }

  const object = await getR2ObjectForRequest(bucket, storageKey, request);

  if (!object) {
    return notFoundResponse();
  }

  return r2ObjectResponse({
    cacheControl,
    contentType: "image/jpeg",
    object,
  });
};
