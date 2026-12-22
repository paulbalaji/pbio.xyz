import { probeFetch } from "./lib/probe-fetch.mjs";

const origin = process.env.ALBUM_PROBE_ORIGIN;
let privateFixtures;
try {
  privateFixtures = JSON.parse(process.env.ALBUM_PROBE_CONFIG || "{}");
  if (
    !privateFixtures ||
    typeof privateFixtures !== "object" ||
    Array.isArray(privateFixtures) ||
    Object.values(privateFixtures).some((value) => typeof value !== "string" || !value)
  ) {
    throw new Error();
  }
} catch {
  throw new Error("ALBUM_PROBE_CONFIG must be a JSON object of nonempty string values.");
}

const probeSetting = (name) =>
  process.env[`ALBUM_PROBE_${name}`] ??
  (Object.hasOwn(privateFixtures, name) ? privateFixtures[name] : undefined);
const publicKey =
  process.env.ALBUM_PROBE_PUBLIC_KEY ?? "albums/singapore/df9648ef76df39cc9cc95915.jpg";
const featuredKey =
  process.env.ALBUM_PROBE_FEATURED_KEY ?? "albums/trust-your-hand/2b5a1478081e39cc14f2bd4e.jpg";
const fallbackKey =
  process.env.ALBUM_PROBE_FALLBACK_KEY ?? "albums/club-mission/c5e801ddf5316a2a95774f46.jpg";
const passwordSlug = probeSetting("PASSWORD_SLUG") ?? "pub-crawl";
const password = probeSetting("PASSWORD");
const listedPasswordSlug = process.env.ALBUM_PROBE_LISTED_PASSWORD_SLUG ?? "pub-crawl";
const listedPasswordSocialPreviewKey =
  process.env.ALBUM_PROBE_LISTED_PASSWORD_SOCIAL_PREVIEW_KEY ??
  "albums/pub-crawl/b76b0e4fd495a61755f8279f.jpg";
const passwordKey = probeSetting("PASSWORD_KEY");
const unlistedSlug = probeSetting("UNLISTED_SLUG");
const unlistedKey = probeSetting("UNLISTED_KEY");
const unlistedSocialPreviewKey = probeSetting("UNLISTED_SOCIAL_PREVIEW_KEY");
const isAuthForm = (html) => /<form\b[^>]*\bclass="[^"]*\balbum-auth\b/.test(html);

if (
  process.env.ALBUM_PROBE_REQUIRE_PRIVATE === "1" &&
  (!passwordKey || !unlistedSlug || !unlistedKey || !unlistedSocialPreviewKey)
) {
  throw new Error("Private album verification requires complete ALBUM_PROBE_CONFIG.");
}

if (process.argv.includes("--validate-config")) {
  console.log("Album probe configuration is valid.");
  process.exit(0);
}

if (!origin) {
  throw new Error("Set ALBUM_PROBE_ORIGIN, for example https://pbio-xyz.pages.dev");
}

const statusProbes = [
  {
    expectCache: "public, max-age=31536000, immutable",
    expectStatus: [200, 206],
    name: "listed cover derivative is public",
    path: `/r2/${publicKey}?w=480&q=82`,
  },
  {
    expectCache: "public, max-age=31536000, immutable",
    expectStatus: [200, 206],
    name: "listed featured derivative is public",
    path: `/r2/${featuredKey}?w=480&q=82`,
  },
  {
    expectCache: "public, max-age=31536000, immutable",
    expectContentType: "image/avif",
    expectStatus: [200, 206],
    headers: {
      Accept: "image/avif,image/webp,image/*,*/*;q=0.8",
    },
    name: "public derivative negotiates a modern format",
    path: `/r2/${publicKey}?f=auto&v=3&w=480&q=78`,
  },
  {
    expectCache: "public, max-age=31536000, immutable",
    expectContentType: "image/jpeg",
    expectStatus: [200, 206],
    name: "stored JPEG fallback derivative responds",
    path: `/r2/${fallbackKey}?f=jpeg&w=900&q=80`,
  },
  {
    expectCache: "public, max-age=31536000, immutable",
    expectContentType: "image/jpeg",
    expectStatus: [200, 206],
    name: "password album social cover preview is public",
    path: `/r2/${listedPasswordSocialPreviewKey}?f=jpeg&preview=social&q=82&w=900`,
  },
  {
    expectCache: "public, max-age=31536000, immutable",
    expectStatus: [200, 206],
    name: "public album original is public",
    path: `/r2/${publicKey}`,
  },
  {
    expectStatus: [400],
    name: "unsupported public derivative width is rejected",
    path: `/r2/${publicKey}?w=1234&q=82`,
  },
  {
    expectStatus: [404],
    name: "unknown manifest object",
    path: "/r2/albums/singapore/not-in-manifest.jpg",
  },
  {
    expectStatus: [404],
    name: "variant prefix cannot be addressed directly",
    path: `/r2/variants/w480/${publicKey}`,
  },
  {
    expectStatus: [404],
    name: "wrong-album object path is rejected",
    path: `/r2/albums/pub-crawl/${publicKey.split("/").at(-1)}`,
  },
  {
    expectStatus: [404],
    name: "password project API is not public",
    path: `/api/projects/${passwordSlug}`,
  },
];

if (passwordKey) {
  statusProbes.push({
    expectStatus: [404],
    name: "password asset requires session",
    path: `/r2/${passwordKey}`,
  });
  statusProbes.push({
    expectStatus: [404],
    name: "password non-cover cannot claim the social preview exception",
    path: `/r2/${passwordKey}?f=jpeg&preview=social&q=82&w=900`,
  });
}

if (unlistedKey) {
  statusProbes.push({
    expectCache: "private, no-store, max-age=0, must-revalidate",
    expectStatus: [200, 206],
    name: "unlisted asset is link-only and private-cache",
    path: `/r2/${unlistedKey}?w=480&q=82`,
  });
}

if (unlistedSocialPreviewKey) {
  statusProbes.push(
    {
      expectCache: "public, max-age=31536000, immutable",
      expectContentType: "image/jpeg",
      expectStatus: [200, 206],
      name: "unlisted album social cover preview is public",
      path: `/r2/${unlistedSocialPreviewKey}?f=jpeg&preview=social&q=82&w=900`,
    },
    {
      expectCache: "private, no-store, max-age=0, must-revalidate",
      expectStatus: [200, 206],
      name: "unlisted social preview exception is limited to 900 pixels",
      path: `/r2/${unlistedSocialPreviewKey}?f=jpeg&preview=social&q=82&w=480`,
    },
  );
}

const runStatusProbe = async (probe) => {
  const url = new URL(probe.path, origin);
  const response = await probeFetch(url, {
    headers: probe.headers,
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  });
  await response.body?.cancel();
  const cacheControl = response.headers.get("Cache-Control") ?? "";
  const contentType = response.headers.get("Content-Type") ?? "";
  const statusMatches = probe.expectStatus.includes(response.status);
  const cacheMatches = probe.expectCache ? cacheControl === probe.expectCache : true;
  const contentTypeMatches = probe.expectContentType
    ? contentType.startsWith(probe.expectContentType)
    : true;

  if (!statusMatches || !cacheMatches || !contentTypeMatches) {
    return {
      cacheControl,
      expectedCache: probe.expectCache,
      contentType,
      expectedContentType: probe.expectContentType,
      expectedStatus: probe.expectStatus,
      name: probe.name,
      ok: false,
      status: response.status,
    };
  }

  return {
    cacheControl,
    contentType,
    name: probe.name,
    ok: true,
    status: response.status,
  };
};

const runPasswordPageProbe = async () => {
  const url = new URL(`/project/${passwordSlug}`, origin);
  const response = await probeFetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  });
  const body = await response.text();
  const referrerPolicy = response.headers.get("Referrer-Policy");
  const hasAuthForm = isAuthForm(body) && !body.includes("No password set yet.");
  const hasGalleryMarkup = body.includes("data-lightbox-trigger");
  const ogImage = body
    .match(/<meta property="og:image" content="([^"]+)"/)?.[1]
    ?.replaceAll("&amp;", "&");
  const twitterImage = body
    .match(/<meta name="twitter:image" content="([^"]+)"/)?.[1]
    ?.replaceAll("&amp;", "&");
  const socialPreview = ogImage ? new URL(ogImage) : undefined;
  const hasSocialCoverPreview =
    socialPreview?.pathname.startsWith(`/r2/albums/${passwordSlug}/`) === true &&
    socialPreview.searchParams.get("f") === "jpeg" &&
    socialPreview.searchParams.get("preview") === "social" &&
    socialPreview.searchParams.get("w") === "900" &&
    twitterImage === ogImage;
  const ok =
    response.status === 200 &&
    referrerPolicy === "same-origin" &&
    hasAuthForm &&
    !hasGalleryMarkup &&
    hasSocialCoverPreview;

  return {
    hasAuthForm,
    hasGalleryMarkup,
    hasSocialCoverPreview,
    name: "password project page exposes only its social cover preview",
    ok,
    referrerPolicy,
    status: response.status,
  };
};

const runUnlistedPageProbe = async () => {
  const url = new URL(`/project/${unlistedSlug}`, origin);
  const response = await probeFetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  });
  const body = await response.text();
  const robots = body.match(/<meta name="robots" content="([^"]+)"/)?.[1];
  const xRobotsTag = response.headers.get("X-Robots-Tag");
  const ogImage = body
    .match(/<meta property="og:image" content="([^"]+)"/)?.[1]
    ?.replaceAll("&amp;", "&");
  const socialPreview = ogImage ? new URL(ogImage) : undefined;
  const hasSocialCoverPreview =
    socialPreview?.pathname.startsWith(`/r2/albums/${unlistedSlug}/`) === true &&
    socialPreview.searchParams.get("f") === "jpeg" &&
    socialPreview.searchParams.get("preview") === "social" &&
    socialPreview.searchParams.get("w") === "900";
  const preventsIndexing = robots?.includes("noindex") && xRobotsTag?.includes("noindex");

  return {
    hasSocialCoverPreview,
    name: "unlisted project has a social preview but prevents indexing",
    ok: response.status === 200 && hasSocialCoverPreview && preventsIndexing,
    preventsIndexing,
    robots,
    status: response.status,
    xRobotsTag,
  };
};

const runPasswordAuthProbe = async () => {
  const url = new URL(`/api/projects/${passwordSlug}/auth`, origin);
  const redirectTo = `/project/${passwordSlug}`;
  const cookieName = `album_auth_${passwordSlug}=`;
  const response = await probeFetch(url, {
    body: new URLSearchParams({
      password,
      redirectTo,
    }),
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Origin: origin,
    },
    method: "POST",
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  });
  const location = response.headers.get("Location") ?? "";
  const cookie = response.headers.get("Set-Cookie")?.split(";", 1)[0] ?? "";
  const hasSessionCookie = cookie.startsWith(cookieName);
  const loggedIn =
    response.status === 303 &&
    location === new URL(redirectTo, origin).toString() &&
    hasSessionCookie;

  let unlocksGallery = false;
  let unlocksOriginal = false;
  if (loggedIn) {
    const gallery = await probeFetch(new URL(redirectTo, origin), {
      headers: { Accept: "text/html", Cookie: cookie },
      redirect: "manual",
      signal: AbortSignal.timeout(20_000),
    });
    const body = await gallery.text();
    const assetPath = body.match(
      /data-lightbox-src="(\/r2\/albums\/[a-z0-9-]+\/[a-z0-9]+\.jpg)"/,
    )?.[1];
    unlocksGallery =
      gallery.ok &&
      !isAuthForm(body) &&
      gallery.headers.get("Cache-Control")?.includes("no-store") === true &&
      assetPath?.startsWith(`/r2/albums/${passwordSlug}/`) === true;

    if (unlocksGallery && assetPath) {
      const assetUrl = new URL(assetPath, origin);
      const checkAsset = (headers) =>
        probeFetch(assetUrl, {
          headers,
          method: "HEAD",
          redirect: "manual",
          signal: AbortSignal.timeout(20_000),
        });
      const [authorized, anonymous] = await Promise.all([
        checkAsset({ Cookie: cookie }),
        checkAsset({}),
      ]);
      unlocksOriginal =
        authorized.ok &&
        authorized.headers.get("Cache-Control")?.includes("no-store") === true &&
        anonymous.status === 404;
    }
  }

  return {
    hasSessionCookie,
    name: "password project auth unlocks a private gallery and original",
    ok: loggedIn && unlocksGallery && unlocksOriginal,
    status: response.status,
    unlocksGallery,
    unlocksOriginal,
  };
};

const runPasswordAuthGetProbe = async () => {
  const url = new URL(`/api/projects/${passwordSlug}/auth`, origin);
  const response = await probeFetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  });
  const location = response.headers.get("Location") ?? "";
  const ok =
    response.status === 303 && location === new URL(`/project/${passwordSlug}`, origin).toString();

  return {
    name: "password project auth GET redirects to project",
    ok,
    status: response.status,
  };
};

const runAlbumIndexProbe = async () => {
  const url = new URL("/api/projects", origin);
  const response = await probeFetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  });
  const body = await response.text();
  const albums = JSON.parse(body);
  const exposesPasswordHash = body.includes("passwordHash") || body.includes("pbkdf2-sha256");
  const includesListedPasswordProject = Array.isArray(albums)
    ? albums.some((album) => album.slug === listedPasswordSlug && album.locked === true)
    : false;
  const excludesUnlistedProject =
    !unlistedSlug ||
    (Array.isArray(albums) && albums.every((album) => album.slug !== unlistedSlug));
  const ok =
    response.status === 200 &&
    response.headers.get("content-type")?.startsWith("application/json") === true &&
    includesListedPasswordProject &&
    excludesUnlistedProject &&
    !exposesPasswordHash;

  return {
    excludesUnlistedProject,
    exposesPasswordHash,
    includesListedPasswordProject,
    name: "project index lists locked projects without hashes",
    ok,
    status: response.status,
  };
};

try {
  const results = [
    ...(await Promise.all(statusProbes.map(runStatusProbe))),
    await runAlbumIndexProbe(),
    await runPasswordPageProbe(),
    ...(unlistedSlug ? [await runUnlistedPageProbe()] : []),
    ...(password ? [await runPasswordAuthProbe()] : []),
    await runPasswordAuthGetProbe(),
  ];
  const failures = results.filter((result) => !result.ok);
  console.log(JSON.stringify({ failures, results }, null, 2));
  process.exitCode = failures.length > 0 ? 1 : 0;
} catch {
  // Fetch and parse errors can embed URLs, headers, or fixture values.
  console.error("Album probe could not complete its requests or read a response.");
  process.exitCode = 1;
}
