import { glob } from "node:fs/promises";
import { photoSrcset, storedPreviewSrcset, thumbnailSrcset } from "../shared/images/local.ts";

const origin = process.env.SITE_WARM_ORIGIN ?? "https://pbio.xyz";
const concurrency = Number(process.env.SITE_WARM_CONCURRENCY ?? 4);
const includeAllGalleryImages = process.argv.includes("--all-images");
const planOnly = process.argv.includes("--plan");
const retryCount = Number(process.env.SITE_WARM_RETRIES ?? 1);
const timeoutMs = Number(process.env.SITE_WARM_TIMEOUT_MS ?? 30_000);
const originUrl = new URL(origin);
const modernImageAccept = "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8";
const builtAssetDirectory = process.env.SITE_WARM_ASSET_DIRECTORY;
const builtAssetPaths = builtAssetDirectory
  ? new Set(
      (await Array.fromAsync(glob("_astro/**/*", { cwd: builtAssetDirectory }))).map(
        (path) => `/${path}`,
      ),
    )
  : undefined;

if (builtAssetPaths?.size === 0) {
  throw new Error(`No built Astro assets found in ${builtAssetDirectory}.`);
}

if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 32) {
  throw new Error("SITE_WARM_CONCURRENCY must be an integer from 1 to 32.");
}

if (!Number.isInteger(retryCount) || retryCount < 0 || retryCount > 4) {
  throw new Error("SITE_WARM_RETRIES must be an integer from 0 to 4.");
}

const fetchWarm = (path, init = {}) =>
  fetch(new URL(path, origin), {
    ...init,
    headers: {
      Accept: "text/html,application/json,image/avif,image/webp,image/*,*/*;q=0.8",
      "User-Agent": "pbio-cache-warmer/1.0",
      ...init.headers,
    },
    signal: AbortSignal.timeout(timeoutMs),
  });

const wait = (delayMs) => new Promise((resolve) => setTimeout(resolve, delayMs));

const fetchWarmWithRetry = async (path, init = {}) => {
  let lastError;

  for (let attempt = 0; attempt <= retryCount; attempt += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const response = await fetchWarm(path, init);

      if ((response.status !== 429 && response.status < 500) || attempt === retryCount) {
        return response;
      }

      // eslint-disable-next-line no-await-in-loop
      await response.body?.cancel();
    } catch (error) {
      lastError = error;

      if (attempt === retryCount) {
        throw error;
      }
    }

    // A little jitter prevents repeated transform bursts from lining up at the edge.
    // eslint-disable-next-line no-await-in-loop
    await wait(300 * 2 ** attempt + Math.floor(Math.random() * 150));
  }

  throw lastError;
};

const getJson = async (path) => {
  const response = await fetchWarmWithRetry(path, {
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`${path} returned HTTP ${response.status}`);
  }

  return response.json();
};

const decodeHtmlAttribute = (value) =>
  value.replaceAll("&amp;", "&").replaceAll("&quot;", '"').replaceAll("&#39;", "'");

const cacheableAssetPath = (value) => {
  try {
    const url = new URL(value, origin);

    if (url.origin !== originUrl.origin) {
      return undefined;
    }

    if (url.pathname.startsWith("/r2/") && url.search.length === 0) {
      return undefined;
    }

    if (
      url.pathname.startsWith("/_astro/") ||
      url.pathname.startsWith("/fonts/") ||
      // Includes album derivatives and tracker posters (/r2/tracker/posters/*?w=…&f=auto).
      url.pathname.startsWith("/r2/") ||
      url.pathname === "/favicon.svg"
    ) {
      return `${url.pathname}${url.search}`;
    }
  } catch {
    return undefined;
  }

  return undefined;
};

const extractAssetPaths = (html) => {
  const paths = new Set();
  const attributes = html.matchAll(/(?:src|srcset|href|data-[\w-]+)="([^"]+)"/g);

  for (const [, rawValue] of attributes) {
    const value = decodeHtmlAttribute(rawValue);

    for (const candidate of value.split(",")) {
      const path = cacheableAssetPath(candidate.trim().split(/\s+/)[0]);

      if (path) {
        paths.add(path);
      }
    }
  }

  return paths;
};

const extractCriticalAssetPaths = (html) => {
  const criticalMarkup = [...html.matchAll(/<(?:img|link|script)\b[^>]*>/g)]
    .map(([tag]) => tag)
    .filter(
      (tag) =>
        !tag.startsWith("<img") ||
        !/\bloading="lazy"/.test(tag) ||
        /\bfetchpriority="high"/.test(tag),
    )
    .join("\n");

  return extractAssetPaths(criticalMarkup);
};

const runPool = async (items, worker) => {
  let nextIndex = 0;
  const results = [];
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      // Each runner is intentionally sequential; the pool bounds aggregate CDN and R2 pressure.
      // eslint-disable-next-line no-await-in-loop
      results[index] = await worker(items[index]);
    }
  });

  await Promise.all(runners);
  return results;
};

const [projects, collections] = await Promise.all([
  getJson("/api/projects"),
  getJson("/api/collections"),
]);

if (!Array.isArray(projects) || !Array.isArray(collections)) {
  throw new Error("The public project indexes did not return arrays.");
}

const publicProjectRoutes = projects
  .filter((project) => project && project.locked !== true && typeof project.href === "string")
  .map((project) => {
    const url = new URL(project.href, originUrl);
    return url.origin === originUrl.origin ? `${url.pathname}${url.search}` : undefined;
  })
  .filter(Boolean);
// /tracker is not critical: only its eager posters (and scripts/styles) are warmed, not every card.
const pagePaths = [...new Set(["/", "/projects", "/about", "/tracker", ...publicProjectRoutes])];
const criticalPagePaths = new Set(["/", "/projects", "/about"]);
const assetPaths = new Set(["/favicon.svg", "/fonts/manrope-latin.woff2"]);
const pageResults = await runPool(pagePaths, async (path) => {
  let response = await fetchWarmWithRetry(path, { headers: { Accept: "text/html" } });
  let html = await response.text();
  const outdatedAssets = () =>
    builtAssetPaths && response.ok
      ? [...extractAssetPaths(html)].filter(
          (asset) => asset.startsWith("/_astro/") && !builtAssetPaths.has(asset.split("?")[0]),
        )
      : [];

  for (
    let refreshAttempt = 0;
    (response.headers.get("CF-Cache-Status") === "UPDATING" || outdatedAssets().length > 0) &&
    refreshAttempt < (builtAssetPaths ? 6 : 3);
    refreshAttempt += 1
  ) {
    // Deployment activation can briefly reach different versions across requests. Keep using the
    // ordinary URL so this checks the visitor's cached representation, not a query-string bypass.
    console.warn(
      `Waiting for current HTML at ${path}; outdated assets: ${outdatedAssets().join(", ") || "cache revalidation"}.`,
    );
    // eslint-disable-next-line no-await-in-loop
    await wait(builtAssetPaths ? 5000 : 250 * 2 ** refreshAttempt);
    // eslint-disable-next-line no-await-in-loop
    response = await fetchWarmWithRetry(path, { headers: { Accept: "text/html" } });
    // eslint-disable-next-line no-await-in-loop
    html = await response.text();
  }

  if (outdatedAssets().length > 0) {
    throw new Error(
      `${path} still references assets outside the deployed build: ${outdatedAssets().join(", ")}`,
    );
  }

  if (response.ok) {
    const discoveredAssets =
      includeAllGalleryImages || criticalPagePaths.has(path)
        ? extractAssetPaths(html)
        : extractCriticalAssetPaths(html);

    for (const assetPath of discoveredAssets) {
      assetPaths.add(assetPath);
    }

    if (includeAllGalleryImages) {
      for (const [, rawSrc] of html.matchAll(/\bdata-lightbox-src="([^"]+)"/g)) {
        const src = decodeHtmlAttribute(rawSrc);

        for (const srcset of [thumbnailSrcset(src), photoSrcset(src), storedPreviewSrcset(src)]) {
          for (const candidate of srcset?.split(", ") ?? []) {
            const assetPath = cacheableAssetPath(candidate.split(" ")[0]);
            if (assetPath) assetPaths.add(assetPath);
          }
        }
      }
    }
  }

  return {
    cacheStatus: response.headers.get("CF-Cache-Status"),
    ok: response.ok,
    path,
    status: response.status,
  };
});

const assetResults = planOnly
  ? []
  : await (() => {
      let completedAssets = 0;
      const recordCompletedAsset = () => {
        completedAssets += 1;

        if (completedAssets % 100 === 0 || completedAssets === assetPaths.size) {
          console.log(`Warmed ${completedAssets}/${assetPaths.size} assets.`);
        }
      };

      return runPool([...assetPaths], async (path) => {
        const response = await fetchWarmWithRetry(path, {
          headers: {
            Accept: path.includes("f=auto") ? modernImageAccept : "image/*,*/*;q=0.8",
          },
        });
        await response.arrayBuffer();
        const responseContentType = response.headers.get("Content-Type") ?? "";
        const modernFormatMissing =
          path.includes("f=auto") && !/^image\/(?:avif|webp)(?:;|$)/.test(responseContentType);

        if ((!response.ok || modernFormatMissing) && path.includes("f=auto")) {
          const fallbackUrl = new URL(path, originUrl);
          fallbackUrl.searchParams.delete("f");
          const fallbackPath = `${fallbackUrl.pathname}${fallbackUrl.search}`;
          const fallbackResponse = await fetchWarmWithRetry(fallbackPath, {
            headers: { Accept: "image/jpeg,image/*,*/*;q=0.8" },
          });
          await fallbackResponse.arrayBuffer();
          recordCompletedAsset();

          return {
            cacheStatus: response.headers.get("CF-Cache-Status"),
            degraded: fallbackResponse.ok,
            fallbackPath,
            ok: fallbackResponse.ok,
            path,
            status: response.status,
          };
        }

        recordCompletedAsset();

        return {
          cacheStatus: response.headers.get("CF-Cache-Status"),
          ok: response.ok,
          path,
          status: response.status,
        };
      });
    })();

const results = [...pageResults, ...assetResults];
const failures = results.filter((result) => !result.ok);
const degraded = results.filter((result) => result.degraded);
const cacheStatuses = Object.fromEntries(
  Object.entries(Object.groupBy(results, (result) => result.cacheStatus ?? "none")).map(
    ([status, entries]) => [status, entries.length],
  ),
);

console.log(
  JSON.stringify(
    {
      assetCount: assetPaths.size,
      cacheStatuses,
      degraded: degraded.slice(0, 20),
      excludedCollectionPages: collections.length,
      degradedModernImages: degraded.length,
      failures: failures.slice(0, 20),
      mode: includeAllGalleryImages ? "all-public-derivatives" : "critical-images",
      origin,
      pageCount: pageResults.length,
      planOnly,
    },
    null,
    2,
  ),
);

if (failures.length > 0) {
  process.exitCode = 1;
}
