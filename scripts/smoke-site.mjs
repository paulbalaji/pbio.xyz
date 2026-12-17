const origin = process.env.SITE_SMOKE_ORIGIN;

if (!origin) {
  throw new Error("Set SITE_SMOKE_ORIGIN, for example https://pbio.xyz");
}

const fetchBounded = (path, init) =>
  fetch(new URL(path, origin), {
    ...init,
    signal: AbortSignal.timeout(20_000),
  });

const imageWorkerOrigin = process.env.SITE_SMOKE_IMAGE_WORKER_ORIGIN;
const failures = [];
const results = [];
const warnings = [];

// Workers.dev origins are not behind Bot Fight Mode. When a caller deliberately points the smoke at
// a challenged canonical host, report challenges as warnings instead of claiming checks passed.
const allowBotChallenge = process.env.SITE_SMOKE_ALLOW_BOT_CHALLENGE === "1";
const isBotChallenge = (response) =>
  response.status === 403 && response.headers.get("cf-mitigated") === "challenge";
const reportChallenge = (name, response) => {
  const warning = `${name}: blocked by a Cloudflare bot challenge at ${response.url}; unverified.`;
  warnings.push(warning);
  if (process.env.GITHUB_ACTIONS === "true") console.log(`::warning::${warning}`);
};

const expectResponse = async ({ contentType, includes, name, path, status = 200 }) => {
  const response = await fetchBounded(path);
  const body = includes ? await response.text() : undefined;
  if (allowBotChallenge && isBotChallenge(response)) {
    reportChallenge(name, response);
    return { body: undefined, response };
  }
  const actualContentType = response.headers.get("Content-Type") ?? "";
  const ok =
    response.status === status &&
    (!contentType || actualContentType.includes(contentType)) &&
    (!includes || body?.includes(includes));
  const result = {
    contentType: actualContentType,
    cfMitigated: response.headers.get("cf-mitigated"),
    cfRay: response.headers.get("cf-ray"),
    ...(!ok && body ? { responseTitle: body.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] } : {}),
    name,
    ok,
    status: response.status,
    url: response.url,
  };

  results.push(result);
  if (!ok) failures.push(result);

  return { body, response };
};

const { body: homeHtml, response: homeResponse } = await expectResponse({
  contentType: "text/html",
  includes: "Hey 👋 I'm Paul",
  name: "homepage renders",
  path: "/",
});

await expectResponse({
  contentType: "text/html",
  includes: "japan-day-21",
  name: "projects index renders current galleries",
  path: "/projects",
});

const contentEncoding = homeResponse.headers.get("Content-Encoding");
const compressedHtmlResult = {
  contentEncoding,
  name: "HTML compression is enabled",
  ok: ["br", "gzip", "zstd"].includes(contentEncoding),
  status: homeResponse.status,
  url: homeResponse.url,
};
results.push(compressedHtmlResult);
if (!compressedHtmlResult.ok) failures.push(compressedHtmlResult);
await expectResponse({
  contentType: "text/html",
  includes: "data-lightbox-trigger",
  name: "gallery renders lightbox images",
  path: "/project/japan-day-21",
});
await expectResponse({
  contentType: "application/json",
  includes: '"slug"',
  name: "projects API responds",
  path: "/api/projects",
});
const modernImage = await fetchBounded(
  "/r2/albums/singapore/df9648ef76df39cc9cc95915.jpg?f=auto&v=3&w=480&q=78",
  {
    headers: {
      Accept: "image/avif,image/webp,image/*,*/*;q=0.8",
    },
  },
);
const modernImageResult = {
  cacheControl: modernImage.headers.get("Cache-Control"),
  contentType: modernImage.headers.get("Content-Type"),
  name: "modern CDN image responds",
  ok:
    modernImage.status === 200 &&
    modernImage.headers.get("Content-Type") === "image/avif" &&
    modernImage.headers.get("Cache-Control")?.includes("immutable"),
  status: modernImage.status,
  url: modernImage.url,
};
results.push(modernImageResult);
if (!modernImageResult.ok) failures.push(modernImageResult);

const stylesheetPath = homeHtml?.match(/href="(\/_astro\/[^"]+\.css)"/)?.[1];
if (!stylesheetPath) {
  failures.push({ name: "homepage exposes a built stylesheet", ok: false });
} else {
  const stylesheet = await fetchBounded(stylesheetPath);
  const stylesheetResult = {
    cacheControl: stylesheet.headers.get("Cache-Control"),
    cfCacheStatus: stylesheet.headers.get("CF-Cache-Status"),
    name: "static assets use immutable CDN caching",
    ok: stylesheet.status === 200 && stylesheet.headers.get("Cache-Control")?.includes("immutable"),
    status: stylesheet.status,
    url: stylesheet.url,
  };
  results.push(stylesheetResult);
  if (!stylesheetResult.ok) failures.push(stylesheetResult);
}

const font = await fetchBounded("/fonts/manrope-latin.woff2");
const fontResult = {
  cacheControl: font.headers.get("Cache-Control"),
  name: "font has a positive browser cache lifetime",
  ok: font.status === 200 && font.headers.get("Cache-Control")?.includes("max-age=2592000"),
  status: font.status,
  url: font.url,
};
results.push(fontResult);
if (!fontResult.ok) failures.push(fontResult);

const compatibilityRedirect = await fetchBounded("/portfolio", { redirect: "manual" });
const compatibilityLocation = compatibilityRedirect.headers.get("Location");
const compatibilityRedirectResult = {
  location: compatibilityLocation,
  cfMitigated: compatibilityRedirect.headers.get("cf-mitigated"),
  cfRay: compatibilityRedirect.headers.get("cf-ray"),
  name: "compatibility redirects are served before the Worker",
  ok:
    compatibilityRedirect.status === 301 &&
    compatibilityLocation !== null &&
    new URL(compatibilityLocation, origin).pathname === "/projects",
  status: compatibilityRedirect.status,
  url: compatibilityRedirect.url,
};
results.push(compatibilityRedirectResult);
if (!compatibilityRedirectResult.ok) failures.push(compatibilityRedirectResult);

// Tracker: quiet (noindex) page that must never ship private viewing/gameplay evidence.
// Structural markers only; never hardcode private titles or account names in this repo.
// SITE_SMOKE_TRACKER=skip exists solely for smoking an older deployment without /tracker.
if (process.env.SITE_SMOKE_TRACKER !== "skip") {
  const trackerJsBudgetBytes = Number(process.env.SITE_SMOKE_TRACKER_JS_BUDGET ?? 80 * 1024);
  // Key-shaped markers: private field names match only as whole identifiers (quoted JSON keys,
  // object keys or property access), never as words inside a title such as "The Episodes".
  const privateTrackerMarkers = [
    ...[
      "identityBasis",
      "episodeLabelGroups",
      "removedTrackerIds",
      "rawLabels",
      "historyRows",
      "pendingHistoryRows",
      "candidateGroups",
      "uniqueEpisodesViewed",
      "remainingMinutes",
      "achievementsUnlocked",
      "timePlayed",
    ].map((name) => new RegExp(`(?<![\\w$])${name}(?![\\w$])`)),
    // Private export and provider-history locations.
    "NetflixViewingHistory",
    "netflix.com/viewingactivity",
    "gp/video/settings/watch-history",
    // Provider-attributed playback dates (evidence rows), as opposed to Paul's curated dates.
    /(?<![\w$])["']?source["']?\s*:\s*\{[^{}]*\}\s*,\s*["']?lastViewedOn/,
    /(?<![\w$])["']?provider["']?\s*:\s*[^,{}]{1,80},[^{}]{0,400}?["']?lastViewedOn/,
  ];
  const findPrivateMarkers = (text) =>
    privateTrackerMarkers
      .filter((marker) => (typeof marker === "string" ? text.includes(marker) : marker.test(text)))
      .map(String);
  const record = (result) => {
    results.push(result);
    if (!result.ok) failures.push(result);
  };

  const trackerResponse = await fetchBounded("/tracker");
  const trackerHtml = await trackerResponse.text();
  if (allowBotChallenge && isBotChallenge(trackerResponse)) {
    reportChallenge("tracker renders", trackerResponse);
  } else {
    const robotsMeta =
      trackerHtml
        .match(/<meta\b[^>]*\bname=["']robots["'][^>]*>/i)?.[0]
        ?.match(/\bcontent=["']([^"']*)["']/i)?.[1] ?? null;
    const robotsHeader = trackerResponse.headers.get("X-Robots-Tag");
    record({
      contentType: trackerResponse.headers.get("Content-Type"),
      cfRay: trackerResponse.headers.get("cf-ray"),
      name: "tracker renders",
      ok:
        trackerResponse.status === 200 &&
        (trackerResponse.headers.get("Content-Type") ?? "").includes("text/html"),
      status: trackerResponse.status,
      url: trackerResponse.url,
    });
    record({
      name: "tracker is noindex in meta and X-Robots-Tag",
      ok: /\bnoindex\b/i.test(robotsMeta ?? "") && /\bnoindex\b/i.test(robotsHeader ?? ""),
      robotsHeader,
      robotsMeta,
      url: trackerResponse.url,
    });
    record({
      name: "tracker omits canonical and social preview tags",
      ok: !/<link\b[^>]*\brel=["']canonical["']|<meta\b[^>]*\b(?:property=["']og:|name=["']twitter:)/i.test(
        trackerHtml,
      ),
      url: trackerResponse.url,
    });

    const scriptPathsFrom = (html) =>
      new Set(
        [
          ...html.matchAll(
            /<(?:script\b[^>]*\bsrc|link\b[^>]*\brel=["']modulepreload["'][^>]*\bhref)=["']([^"']+\.js)["']/gi,
          ),
        ]
          .map(([, value]) => new URL(value, origin))
          .filter(
            (url) => url.origin === new URL(origin).origin && url.pathname.startsWith("/_astro/"),
          )
          .map((url) => url.pathname),
      );
    // Follow static and dynamic chunk imports so shared chunks cannot hide private data.
    const crawlScripts = async (entryPaths, loaded) => {
      const bodies = new Map();
      const queue = [...entryPaths];
      while (queue.length > 0 && bodies.size < 40) {
        const path = queue.shift();
        if (bodies.has(path)) continue;
        let script = loaded?.get(path);
        if (!script) {
          // eslint-disable-next-line no-await-in-loop
          const response = await fetchBounded(path);
          // eslint-disable-next-line no-await-in-loop
          const text = response.ok ? await response.text() : "";
          script = { ok: response.ok, status: response.status, text };
        }
        bodies.set(path, script);
        for (const [, specifier] of script.text.matchAll(
          /(?:\bfrom|\bimport)\s*\(?\s*["'`]([^"'`]+\.js)["'`]/g,
        )) {
          const url = new URL(specifier, new URL(path, origin));
          if (url.pathname.startsWith("/_astro/")) queue.push(url.pathname);
        }
      }
      return bodies;
    };

    const trackerScripts = await crawlScripts(scriptPathsFrom(trackerHtml));
    const sharedScripts = homeHtml
      ? await crawlScripts(scriptPathsFrom(homeHtml), trackerScripts)
      : new Map();
    const pageScripts = [...trackerScripts].filter(([path]) => !sharedScripts.has(path));
    const pageScriptBytes = pageScripts.reduce(
      (total, [, script]) => total + Buffer.byteLength(script.text),
      0,
    );
    const brokenScripts = [...trackerScripts]
      .filter(([, script]) => !script.ok)
      .map(([path, script]) => `${path} (${script.status})`);
    record({
      brokenScripts,
      name: "tracker scripts load",
      ok: brokenScripts.length === 0,
      scripts: [...trackerScripts.keys()],
    });
    record({
      budgetBytes: trackerJsBudgetBytes,
      bytes: pageScriptBytes,
      name: "tracker page-specific JS stays under budget",
      ok: pageScriptBytes <= trackerJsBudgetBytes,
      scripts: pageScripts.map(([path, script]) => `${path} (${Buffer.byteLength(script.text)})`),
    });
    const leaks = [
      ...findPrivateMarkers(trackerHtml).map((marker) => `/tracker HTML: ${marker}`),
      ...[...trackerScripts].flatMap(([path, script]) =>
        findPrivateMarkers(script.text).map((marker) => `${path}: ${marker}`),
      ),
    ];
    record({
      leaks,
      name: "tracker HTML and JS contain no private evidence markers",
      ok: leaks.length === 0,
    });

    const posterTag = [...trackerHtml.matchAll(/<img\b[^>]*>/gi)]
      .map(([tag]) => tag)
      .find((tag) => /\bsrc=["'][^"']*\/r2\/tracker\//i.test(tag));
    const posterPath = posterTag?.match(/\bsrc=["']([^"']+)["']/i)?.[1]?.replaceAll("&amp;", "&");
    if (!posterPath) {
      record({ name: "tracker references an R2 poster", ok: false, url: trackerResponse.url });
    } else {
      const poster = await fetchBounded(posterPath, {
        headers: { Accept: "image/avif,image/webp,image/*,*/*;q=0.8" },
      });
      await poster.arrayBuffer();
      record({
        cacheControl: poster.headers.get("Cache-Control"),
        contentType: poster.headers.get("Content-Type"),
        name: "tracker poster responds from R2",
        ok:
          poster.status === 200 && (poster.headers.get("Content-Type") ?? "").startsWith("image/"),
        status: poster.status,
        url: poster.url,
      });

      if (imageWorkerOrigin) {
        // pbio.xyz/r2/* is routed to the standalone image Worker, not the site Worker smoked here.
        // A stale image Worker poster map would 404 new posters for real visitors while this origin
        // passes, so probe it directly. Previews share the production image Worker, which only picks
        // up new posters on merge, so there a miss is a warning rather than a failure.
        const imageWorkerUrl = new URL(posterPath, imageWorkerOrigin);
        const imageWorkerPoster = await fetch(imageWorkerUrl, {
          headers: { Accept: "image/avif,image/webp,image/*,*/*;q=0.8" },
          signal: AbortSignal.timeout(20_000),
        });
        await imageWorkerPoster.arrayBuffer();
        const imageWorkerOk =
          imageWorkerPoster.status === 200 &&
          (imageWorkerPoster.headers.get("Content-Type") ?? "").startsWith("image/");
        if (!imageWorkerOk && new URL(origin).hostname.includes("-preview.")) {
          warnings.push(
            `Image Worker returned ${imageWorkerPoster.status} for ${imageWorkerUrl.pathname}; it deploys new posters on merge to main.`,
          );
        } else {
          record({
            name: "tracker poster responds from the standalone image Worker",
            ok: imageWorkerOk,
            status: imageWorkerPoster.status,
            url: imageWorkerUrl.toString(),
          });
        }
      }
    }
  }
}

console.log(JSON.stringify({ failures, origin, results, warnings }, null, 2));

if (failures.length > 0) {
  process.exitCode = 1;
}
