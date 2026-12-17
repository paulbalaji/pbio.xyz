import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { pbkdf2Sync, randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { build } from "esbuild";
import imageConfig from "../workers/images/cloudflare.config.ts";
const { trackerPosters } = await import("../config/tracker-posters.ts");
const { trackerPosterFormats, trackerPosterPrefix, trackerPosterVariantKey, trackerPosterWidths } =
  await import("../shared/images/tracker-poster-keys.ts");
const passwordAlbumSlug = "fixture-password";
const unlistedAlbumSlug = "fixture-unlisted";
const ref = (slug, id) => ({
  objectKey: `albums/${slug}/${id}.jpg`,
  src: `/r2/albums/${slug}/${id}.jpg`,
  alt: "test image",
  width: 100,
  height: 100,
});
const privateAlbum = (slug, visibility, cover) => ({
  slug,
  title: "Test Album",
  description: "",
  prefix: `albums/${slug}/`,
  visibility,
  listed: false,
  cover: cover.src,
  date: "2026-09-20",
  dateDisplay: visibility === "password" ? "month" : "day",
  sortDate: "2026-09-20T22:00:00Z",
  imageSlug: slug,
});
const passwordCover = ref(passwordAlbumSlug, "missing-variant");
const unlistedCover = ref(unlistedAlbumSlug, "private");
const privateAlbums = {
  albums: [
    privateAlbum(passwordAlbumSlug, "password", passwordCover),
    privateAlbum(unlistedAlbumSlug, "unlisted", unlistedCover),
  ],
  previews: {
    [passwordAlbumSlug]: { cover: passwordCover, featured: [] },
    [unlistedAlbumSlug]: { cover: unlistedCover, featured: [] },
  },
};
const hash = (password) => {
  const salt = randomBytes(16);
  const digest = pbkdf2Sync(password, salt, 100_000, 32, "sha256");

  return `pbkdf2-sha256:100000:${salt.toString("base64url")}:${digest.toString("base64url")}`;
};
const password = randomBytes(24).toString("base64url");
const passwordHashes = JSON.stringify({ [passwordAlbumSlug]: hash(password) });
const rotatedPasswordHashes = JSON.stringify({ [passwordAlbumSlug]: hash(password) });
// Test-only routes and mutable policies live exclusively in the ignored local runtime bundle.
await mkdir("tmp/image-cache-tests", { recursive: true });
assert.equal(imageConfig.worker.cache.enabled, false);
await writeFile(
  "tmp/image-cache-tests/image-test-entry.ts",
  `import worker from '../../workers/images/index';
import {loadAlbumPreviews} from '../../shared/site-config/runtime';
import {albums} from '../../config/albums';
import {POST as authenticateAlbum} from '../../src/pages/api/projects/[slug]/auth';
import {GET as siteImage} from '../../src/pages/r2/[...key]';
import {POST as vitals} from '../../src/pages/api/vitals';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const authPath = url.pathname.match(/^\\/api\\/projects\\/([^/]+)\\/auth$/);

    if (authPath) {
      return authenticateAlbum({ request, params: { slug: authPath[1] } });
    }

    if (url.pathname.startsWith('/__site/r2/')) {
      return siteImage({
        request,
        locals: { cfContext: ctx },
        params: { key: url.pathname.slice('/__site/r2/'.length) }
      });
    }

    if (url.pathname === '/__prime') {
      return Response.json(await loadAlbumPreviews(env.PHOTO_BUCKET));
    }

    if (url.pathname === '/__revoke-public') {
      albums.mulimba.visibility = 'password';
      return new Response(null, { status: 204 });
    }

    if (url.pathname === '/__oversize-vitals') {
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(1200));
          controller.enqueue(new Uint8Array(1200));
          controller.close();
        }
      });
      return vitals({ request: new Request(request.url, { method: 'POST', body }) });
    }

    const useRotatedHash = url.pathname.startsWith('/__rotated/');
    const useMalformedPrivateConfig = url.pathname.startsWith('/__invalid-config/');

    if (useRotatedHash || useMalformedPrivateConfig) {
      url.pathname = url.pathname.replace(/^\\/[^/]+/, '');
      return worker.fetch(new Request(url, request), {
        ...env,
        ALBUM_PASSWORD_HASHES: useRotatedHash ? env.ROTATED_PASSWORD_HASHES : env.ALBUM_PASSWORD_HASHES,
        PRIVATE_ALBUMS: useMalformedPrivateConfig ? 'invalid' : env.PRIVATE_ALBUMS
      }, ctx);
    }

    if (url.pathname.endsWith('/mulimba/new.jpg')) {
      return worker.fetch(request, {
        ...env,
        IMAGES: {
          input: () => ({
            transform: () => ({
              output: () => ({
                response: () => new Response('generated avif'),
                contentType: () => 'image/avif',
              }),
            }),
          }),
        },
      }, ctx);
    }

    return worker.fetch(request, env, ctx);
  }
};`,
);
await build({
  entryPoints: ["tmp/image-cache-tests/image-test-entry.ts"],
  outfile: "tmp/image-cache-tests/image-test-bundle.mjs",
  bundle: true,
  external: ["cloudflare:workers"],
  format: "esm",
  platform: "neutral",
  tsconfig: "tsconfig.json",
});
const mf = new Miniflare(
  convertV4MiniflareOptions({
    name: "image-revocation-test",
    modules: true,
    scriptPath: "tmp/image-cache-tests/image-test-bundle.mjs",
    compatibilityDate: "2026-08-20",
    r2Buckets: ["PHOTO_BUCKET"],
    bindings: {
      ALBUM_AUTH_SECRET: randomBytes(32).toString("base64url"),
      ALBUM_PASSWORD_HASHES: passwordHashes,
      IMAGE_WORKER_ORIGIN: "https://pbio.xyz",
      PRIVATE_ALBUMS: JSON.stringify(privateAlbums),
      ROTATED_PASSWORD_HASHES: rotatedPasswordHashes,
    },
    ratelimits: {
      ALBUM_AUTH_RATE_LIMIT: { namespace_id: "1000", simple: { limit: 5, period: 60 } },
    },
    serviceBindings: { IMAGE_SERVICE: "image-revocation-test" },
  }),
);
try {
  const bucket = await mf.getR2Bucket("PHOTO_BUCKET");
  await Promise.all(
    ["mulimba", "copenhagen", passwordAlbumSlug, unlistedAlbumSlug].map(async (slug) => {
      const images = ["old", "new", "private", "fallback", "missing-variant"].map((id) =>
        Object.assign(ref(slug, id), {
          capturedAt: "2026-09-20T00:00:00Z",
        }),
      );
      await Promise.all([
        bucket.put(
          `manifests/albums/${slug}.json`,
          JSON.stringify({ slug, schemaVersion: 1, generatedAt: "2026-09-20T00:00:00Z", images }),
        ),
        ...images.flatMap((image) =>
          [
            bucket.put(image.objectKey, "original", {
              httpMetadata: { contentType: "image/jpeg" },
            }),
          ].concat(
            (image.src.endsWith("/missing-variant.jpg") ? [] : [480, 900]).map((w) =>
              bucket.put(`variants/w${w}/${image.objectKey}`, "jpeg derivative", {
                httpMetadata: { contentType: "image/jpeg" },
              }),
            ),
          ),
        ),
      ]);
    }),
  );
  const publish = async (id) =>
    bucket.put(
      "manifests/site/v1/album-previews.json",
      JSON.stringify({
        schemaVersion: 1,
        generatedAt: "2026-09-20T00:00:00Z",
        albums: {
          copenhagen: { cover: ref("copenhagen", id), featured: [] },
          [unlistedAlbumSlug]: privateAlbums.previews[unlistedAlbumSlug],
        },
      }),
    );
  const fetch = async (path, headers = {}) => {
    const response = await mf.dispatchFetch(`https://pbio.xyz${path}`, { headers });
    await response.arrayBuffer();
    return response;
  };
  await publish("old");
  await fetch("/__prime");
  const old = "/r2/albums/copenhagen/old.jpg?w=480";
  let r = await fetch(old);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("X-Pbio-Image-Cache"), "MISS");
  r = await fetch(old);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("X-Pbio-Image-Cache"), "HIT");
  const social = "/r2/albums/copenhagen/old.jpg?w=900&f=jpeg&preview=social";
  await fetch(social);
  r = await fetch(social);
  assert.equal(r.headers.get("X-Pbio-Image-Cache"), "HIT");
  await publish("new");
  r = await fetch(old);
  assert.equal(r.status, 404);
  assert.match(r.headers.get("Cache-Control"), /no-store/);
  r = await fetch(social);
  assert.equal(r.status, 404);
  const primed = await mf.dispatchFetch("https://pbio.xyz/__prime");
  const stale = await primed.json();
  assert.equal(stale.copenhagen.cover.objectKey, "albums/copenhagen/old.jpg");
  assert.equal(stale[unlistedAlbumSlug], undefined);
  console.log(
    "R2-only cover + social revocation denies cached bodies while site-rendering metadata remains old: PASS",
  );
  r = await fetch("/r2/albums/copenhagen/new.jpg?w=480");
  assert.equal(r.status, 200);
  const generated = "albums/mulimba/new.jpg";
  const avifUrl = `https://pbio.xyz/r2/${generated}?w=480&f=auto`;
  const avifHeaders = { Accept: "image/avif" };
  const cold = await mf.dispatchFetch(avifUrl, { headers: avifHeaders });
  assert.equal(cold.headers.get("X-Pbio-Image-Cache"), "MISS");
  assert.equal(await cold.text(), "generated avif");
  const warm = await mf.dispatchFetch(avifUrl, { headers: avifHeaders });
  assert.equal(warm.headers.get("X-Pbio-Image-Cache"), "HIT");
  assert.equal(await warm.text(), "generated avif");
  const persisted = await bucket.get(`variants/avif/w480/${generated}`);
  assert.equal(persisted?.httpMetadata.contentType, "image/avif");
  assert.equal(await persisted.text(), "generated avif");
  console.log("Cold AVIF bytes match the cached response and persisted R2 variant: PASS");
  const fallback = "/r2/albums/mulimba/fallback.jpg?w=480&f=auto";
  r = await fetch(fallback, { Accept: "image/avif" });
  assert.equal(r.headers.get("X-Pbio-Image-Fallback"), "jpeg");
  assert.equal(r.headers.get("X-Pbio-Image-Cache"), "MISS");
  r = await fetch(fallback, { Accept: "image/avif" });
  assert.equal(r.headers.get("X-Pbio-Image-Cache"), "HIT");
  assert.equal(r.headers.get("Cache-Control"), "public, max-age=60");
  r = await fetch(fallback, { Accept: "image/webp" });
  assert.equal(r.headers.get("X-Pbio-Image-Cache"), "MISS");
  console.log(
    "Public JPEG fallback cache lasts 60 seconds and negotiated formats use separate keys: PASS",
  );
  const pub = "/r2/albums/mulimba/private.jpg?w=480";
  await fetch(pub);
  r = await fetch(pub);
  assert.equal(r.headers.get("X-Pbio-Image-Cache"), "HIT");
  await fetch("/__revoke-public");
  r = await fetch(pub);
  assert.equal(r.status, 404);
  assert.match(r.headers.get("Cache-Control"), /no-store/);
  console.log("Public→password policy denies previously cached derivative: PASS");
  const login = (candidate, origin = "https://pbio.xyz") =>
    mf.dispatchFetch(`https://pbio.xyz/api/projects/${passwordAlbumSlug}/auth`, {
      method: "POST",
      redirect: "manual",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: origin },
      body: new URLSearchParams({
        password: candidate,
        redirectTo: `/project/${passwordAlbumSlug}?collection=test`,
      }),
    });
  const rejectedLogin = await login("wrong-password");
  assert.equal(rejectedLogin.status, 303);
  assert.equal(rejectedLogin.headers.get("Set-Cookie"), null);
  const failedLoginUrl = new URL(rejectedLogin.headers.get("Location"));
  assert.equal(failedLoginUrl.searchParams.get("collection"), "test");
  assert.equal(failedLoginUrl.searchParams.get("auth"), "failed");
  assert.equal((await login(password, "https://example.test")).status, 403);
  assert.equal((await login("x".repeat(4_097))).status, 413);
  const cookieResponse = await login(password);
  assert.equal(cookieResponse.status, 303);
  assert.match(cookieResponse.headers.get("Set-Cookie"), /HttpOnly; Secure; SameSite=Lax/);
  const cookie = cookieResponse.headers.get("Set-Cookie").split(";")[0];
  await cookieResponse.arrayBuffer();
  const privateOriginal = ref(passwordAlbumSlug, "private").src;
  const priv = `${privateOriginal}?w=480`;
  r = await fetch(priv, { Cookie: cookie });
  assert.equal(r.status, 200);
  assert.match(r.headers.get("Cache-Control"), /private.*no-store/);
  r = await fetch(priv, { Cookie: cookie });
  assert.equal(r.headers.get("X-Pbio-Private-Cache"), "HIT");
  assert.match(r.headers.get("Cloudflare-CDN-Cache-Control"), /private.*no-store/);
  r = await fetch(priv);
  assert.equal(r.status, 404);
  r = await fetch(priv, { Cookie: cookie + "tampered" });
  assert.equal(r.status, 404);
  r = await fetch(`/__rotated${priv}`, { Cookie: cookie });
  assert.equal(r.status, 404);
  r = await fetch(`/__invalid-config${priv}`, { Cookie: cookie });
  assert.equal(r.status, 404);
  const head = await mf.dispatchFetch(`https://pbio.xyz${priv}`, { method: "HEAD" });
  assert.equal(head.status, 404);
  console.log("Authorized private cache HIT retains no-store and anonymous request denied: PASS");
  r = await fetch(privateOriginal);
  assert.equal(r.status, 404);
  r = await fetch("/r2/albums/mulimba/unknown.jpg?w=480");
  assert.equal(r.status, 404);
  console.log("Private originals and non-manifest keys fail closed: PASS");

  const socialWithoutVariant = `${passwordCover.src}?w=900&f=jpeg&preview=social`;
  await Promise.all(
    ["", "/__site"].map(async (prefix) => {
      const missing = await fetch(`${prefix}${socialWithoutVariant}`);
      assert.equal(missing.status, 404);
      assert.match(missing.headers.get("Cache-Control"), /no-store/);
      const unlocked = await fetch(`${prefix}${priv}`, { Cookie: cookie });
      assert.equal(unlocked.status, 200);
      assert.match(unlocked.headers.get("Cache-Control"), /private.*no-store/);
      const unlisted = await fetch(`${prefix}${unlistedCover.src}?w=480`);
      assert.equal(unlisted.status, 200);
      assert.match(unlisted.headers.get("Cache-Control"), /private.*no-store/);
    }),
  );
  console.log("JSON secrets govern login, rotation, private assets, and derivative fallback: PASS");
  r = await fetch("/__oversize-vitals");
  assert.equal(r.status, 413);
  console.log("Vitals rejects oversized streamed bodies: PASS");

  r = await fetch(`${privateOriginal}?w=240`, { Cookie: cookie });
  assert.equal(r.status, 400, "album width allowlist must not gain tracker widths");
  const [posterKey] = Object.values(trackerPosters).map(({ key }) => key);
  assert.ok(posterKey?.startsWith(trackerPosterPrefix), "tracker poster map must not be empty");
  await Promise.all(
    trackerPosterFormats.flatMap((format) =>
      trackerPosterWidths.map((width) => {
        const objectKey = trackerPosterVariantKey(posterKey, width, format);
        return bucket.put(objectKey, `${format}-${width}`, {
          httpMetadata: { contentType: `image/${format}` },
        });
      }),
    ),
  );
  const poster = async (query, headers) => {
    const response = await mf.dispatchFetch(`https://pbio.xyz/r2/${posterKey}${query}`, {
      headers,
    });
    return { response, body: await response.text() };
  };
  let p = await poster("?w=400&f=auto", { Accept: "image/avif,image/webp,*/*" });
  assert.equal(p.response.status, 200);
  assert.equal(p.body, "avif-400");
  assert.equal(p.response.headers.get("Content-Type"), "image/avif");
  assert.equal(p.response.headers.get("Vary"), "Accept");
  assert.equal(p.response.headers.get("Cache-Control"), "public, max-age=31536000, immutable");
  assert.equal(p.response.headers.get("X-Pbio-Image-Cache"), "MISS");
  p = await poster("?w=400&f=auto", { Accept: "image/avif,image/webp,*/*" });
  assert.equal(p.response.headers.get("X-Pbio-Image-Cache"), "HIT");
  assert.equal(p.body, "avif-400");
  assert.equal(p.response.headers.get("Vary"), "Accept");
  p = await poster("?w=400&f=auto", { Accept: "image/webp,*/*" });
  assert.equal(p.body, "webp-400");
  assert.equal(p.response.headers.get("Content-Type"), "image/webp");
  p = await poster("?w=240&f=auto", {});
  assert.equal(p.body, "webp-240");
  p = await poster("?w=720&f=webp", {});
  assert.equal(p.body, "webp-720");
  assert.equal(p.response.headers.get("Vary"), null);
  p = await poster("", {});
  assert.equal(p.body, "webp-720");
  p = await poster("?w=720&f=avif", {});
  assert.equal(p.body, "avif-720");
  for (const [accept, expected] of [
    ["image/avif;q=0, image/webp", "webp"],
    ["image/avif ; q=0.0,image/webp,*/*;q=0.8", "webp"],
    ["image/webp, image/avif;q=0.5", "webp"],
    ["image/avif;q=0.9, image/webp;q=0.5", "avif"],
    ["IMAGE/AVIF;Q=1, image/webp", "avif"],
    ["image/avif;q=abc, image/webp", "webp"],
    ["image/avif;q=2", "webp"],
    ["image/webp,image/*,*/*;q=0.8", "webp"],
    ["*/*", "webp"],
    ["image/avif", "avif"],
  ]) {
    // eslint-disable-next-line no-await-in-loop
    p = await poster("?w=400&f=auto", { Accept: accept });
    assert.equal(p.body, `${expected}-400`, `Accept: ${accept}`);
    assert.equal(p.response.headers.get("Content-Type"), `image/${expected}`, `Accept: ${accept}`);
    assert.equal(p.response.headers.get("Vary"), "Accept");
  }
  console.log("Tracker f=auto honours Accept q-values (q=0 AVIF falls back to WebP): PASS");
  console.log(
    "Allowlisted tracker posters serve pre-generated renditions with immutable caching: PASS",
  );
  for (const query of [
    "?w=480",
    "?w=900&f=auto",
    "?w=1400",
    "?w=400.5",
    "?w=abc",
    "?w=400&f=jpeg",
  ]) {
    // eslint-disable-next-line no-await-in-loop
    p = await poster(query, {});
    assert.equal(p.response.status, 400, `tracker ${query} must be rejected`);
    assert.match(p.response.headers.get("Cache-Control"), /no-store/);
  }
  for (const path of [
    "/r2/tracker/posters/not-in-map-deadbeef.webp?w=400",
    `/r2/${posterKey.replace(/-[0-9a-f]{8}\.webp$/, "-00000000.webp")}?w=400`,
    `/r2/${trackerPosterVariantKey(posterKey, 240, "webp")}`,
    "/r2/tracker/secret.json",
    `/r2/tracker/posters/../../albums/copenhagen/new.jpg`,
    `/r2/${posterKey}/../x`,
  ]) {
    // eslint-disable-next-line no-await-in-loop
    r = await fetch(path);
    assert.equal(r.status, 404, `${path} must 404`);
    assert.match(r.headers.get("Cache-Control"), /no-store/);
  }
  console.log("Tracker widths are limited to 240/400/720 and non-map tracker keys 404: PASS");
  r = await mf.dispatchFetch(`https://pbio.xyz/__site/r2/${posterKey}?w=240&f=webp`);
  assert.equal(r.status, 200);
  assert.equal(await r.text(), "webp-240");
  r = await mf.dispatchFetch("https://pbio.xyz/__site/r2/tracker/posters/nope-12345678.webp");
  assert.equal(r.status, 404);
  await r.arrayBuffer();
  console.log("Site Worker tracker handler shares the same allowlist: PASS");

  const upload = await import("./upload-tracker-posters.mjs");
  assert.equal(
    upload.pipelineVersion,
    "tracker-posters-v1",
    "pipelineVersion re-keys every poster",
  );
  assert.equal(upload.assertPipelineFingerprint(), upload.pinnedPipelineFingerprint);
  for (const changed of [
    { ...upload.pipelineSettings, widths: [...upload.pipelineSettings.widths, 1080] },
    { ...upload.pipelineSettings, formats: ["webp"] },
    {
      ...upload.pipelineSettings,
      encoders: { ...upload.pipelineSettings.encoders, avif: { effort: 5, quality: 60 } },
    },
    { ...upload.pipelineSettings, resize: { withoutEnlargement: false } },
  ]) {
    assert.throws(() => upload.assertPipelineFingerprint(changed), /Bump pipelineVersion/);
  }
  console.log("Changed poster render settings fail until pipelineVersion is bumped: PASS");

  const entries = JSON.parse(await readFile("config/tracker/entries.json", "utf8"));
  const trackedIds = new Set(entries.map(({ id }) => id));
  const [firstId, secondId] = Object.keys(trackerPosters);
  const args = upload.parseArgs(["--", "--only", firstId, "--prune", "--dry-run"]);
  assert.deepEqual(args.only, [firstId]);
  const pruned = { ...trackerPosters };
  assert.deepEqual(upload.pruneUntrackedPosters(pruned, trackedIds), []);
  assert.deepEqual(Object.keys(pruned), Object.keys(trackerPosters));
  const guard = (next, prune) =>
    upload.assertPosterMapGuard({ existing: trackerPosters, next, prune, trackedIds });
  guard(pruned, true);
  const { [secondId]: _dropped, ...withoutTracked } = trackerPosters;
  assert.throws(() => guard(withoutTracked, true), /still in config\/tracker\/entries\.json/);
  const onlyFirst = { [firstId]: trackerPosters[firstId] };
  assert.throws(() => guard(onlyFirst, true), /still in/);
  const withStale = { ...trackerPosters, "gone-title": trackerPosters[firstId] };
  const staleTracked = new Set(trackedIds);
  const staleGuard = (next, prune) =>
    upload.assertPosterMapGuard({ existing: withStale, next, prune, trackedIds: staleTracked });
  const stalePruned = { ...withStale };
  assert.deepEqual(upload.pruneUntrackedPosters(stalePruned, staleTracked), ["gone-title"]);
  staleGuard(stalePruned, true);
  assert.throws(() => staleGuard(stalePruned, false), /without --prune/);
  assert.throws(() => guard(withStale, false), /not in config\/tracker\/entries\.json/);
  for (const bad of ["foo-", "Foo", "a--b", "../x", "", "not-a-tracked-id"]) {
    assert.throws(() => upload.assertTrackerIds([bad], trackedIds, "--only"), /--only/, bad);
  }
  assert.throws(() => upload.assertTrackerIds([firstId, firstId], trackedIds, "ids"), /duplicate/);
  assert.throws(() => upload.parseArgs(["--only", "--prune"]), /--only/);
  assert.throws(() => upload.parseArgs(["--only"]), /--only/);
  assert.throws(() => upload.parseArgs(["--ids", "ids.json"]), /--ids/);
  const dryRun = spawnSync(
    process.execPath,
    [
      "scripts/upload-tracker-posters.mjs",
      "--dry-run",
      "--only",
      firstId,
      "--prune",
      "--source",
      "tmp/image-cache-tests/no-poster-sources",
    ],
    { encoding: "utf8" },
  );
  assert.equal(dryRun.status, 0, dryRun.stderr);
  assert.match(dryRun.stdout, new RegExp(` ${Object.keys(trackerPosters).length} in map;`));
  assert.match(dryRun.stdout, / 0 rendered, 0 unchanged, 0 pruned,/);
  console.log(
    "Poster --only + --prune keeps every tracked id and the map guard fails closed: PASS",
  );
} finally {
  await mf.dispose();
}
