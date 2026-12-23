import assert from "node:assert/strict";
import { pbkdf2Sync, randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { build } from "esbuild";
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
    {
      ...privateAlbum(passwordAlbumSlug, "password", passwordCover),
      selectionSlug: "fixture-selection",
    },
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
await writeFile(
  "tmp/image-cache-tests/image-test-entry.ts",
  `import worker from '../../workers/images/index';
import {loadAlbumPreviews} from '../../shared/site-config/runtime';
import {albums} from '../../config/albums';
import {POST as authenticateAlbum} from '../../src/pages/api/projects/[slug]/auth';
import {GET as projectDetail} from '../../src/pages/api/projects/[slug]';
import {GET as siteImage} from '../../src/pages/r2/[...key]';
import {POST as vitals} from '../../src/pages/api/vitals';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    albums.fixtureSelection = {
      ...albums.mulimba, slug: 'fixture-selection', prefix: 'albums/fixture-selection/', isSelection:true
    };
    const authPath = url.pathname.match(/^\\/api\\/projects\\/([^/]+)\\/auth$/);

    if (authPath) {
      return authenticateAlbum({ request, params: { slug: authPath[1] } });
    }

    if (url.pathname.startsWith('/api/projects/')) {
      return projectDetail({ params: { slug: url.pathname.split('/').at(-1) } });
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
    const duplicateAlbum = url.pathname.startsWith('/__duplicate-album/');
    const duplicateHash = url.pathname.startsWith('/__duplicate-hash/');

    if (useRotatedHash || useMalformedPrivateConfig || duplicateAlbum || duplicateHash) {
      url.pathname = url.pathname.replace(/^\\/[^/]+/, '');
      return worker.fetch(new Request(url, request), {
        ...env,
        ALBUM_PASSWORD_HASHES_2: useRotatedHash ? env.ROTATED_PASSWORD_HASHES : env.ALBUM_PASSWORD_HASHES_2,
        ALBUM_PASSWORD_HASHES: duplicateHash ? env.ALBUM_PASSWORD_HASHES_2 : env.ALBUM_PASSWORD_HASHES,
        PRIVATE_ALBUMS: useMalformedPrivateConfig ? 'invalid' : duplicateAlbum ? env.PRIVATE_ALBUMS_3 : env.PRIVATE_ALBUMS
      }, ctx);
    }

    if (url.pathname === '/__purge-selection' || url.pathname === '/__purge-source') {
      const slug = url.pathname === '/__purge-selection' ? 'fixture-selection' : 'fixture-password';
      const cache = await caches.open('pbio-album-manifests-v1');
      await cache.delete('https://pbio.xyz/__pbio-album-manifest-cache/' + slug + '.json');
      return new Response(null, { status: 204 });
    }
    if (url.pathname.endsWith('/mulimba/new.jpg') || url.pathname.endsWith('/fixture-selection/old.jpg')) {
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
      ALBUM_PASSWORD_HASHES: "{}",
      ALBUM_PASSWORD_HASHES_2: passwordHashes,
      IMAGE_WORKER_ORIGIN: "https://pbio.xyz",
      PRIVATE_ALBUMS: JSON.stringify({ albums: [], previews: {} }),
      PRIVATE_ALBUMS_2: JSON.stringify({
        albums: [privateAlbums.albums[1]],
        previews: { [unlistedAlbumSlug]: privateAlbums.previews[unlistedAlbumSlug] },
      }),
      PRIVATE_ALBUMS_3: JSON.stringify({
        albums: [privateAlbums.albums[0]],
        previews: { [passwordAlbumSlug]: privateAlbums.previews[passwordAlbumSlug] },
      }),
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
  const parts = [
    "p-cd2003f3560c",
    "p-2764dcaabae0",
    "p-20c443e2205c",
    "p-189a45828ee9",
    "p-168d43854ed0",
    "p-608aa277c804",
    "p-6ec0b6079a29",
    "p-4a476f00c401",
  ];
  const capturedAt = "2018-07-10T12:55:22Z";
  await Promise.all(
    [...parts, "thailand"].map((slug) =>
      bucket.put(
        `manifests/albums/${slug}.json`,
        JSON.stringify({
          schemaVersion: 1,
          generatedAt: capturedAt,
          slug,
          images: [{ ...ref(slug, "photo"), capturedAt }],
        }),
      ),
    ),
  );
  const trip = await (await mf.dispatchFetch("https://pbio.xyz/api/projects/thailand")).json();
  assert.equal(trip.sections.length, 1);
  assert.deepEqual(
    trip.sections[0].images.map((image) => image.src),
    parts.map((slug) => ref(slug, "photo").src),
  );
  // The combined page does not introduce an additional public storage prefix.
  await bucket.put("variants/w480/albums/thailand/photo.jpg", "fixture");
  assert.equal((await fetch("/r2/albums/thailand/photo.jpg?w=480")).status, 404);
  console.log("Thailand combines all eight manifests in order with original image URLs: PASS");
  await bucket.put("variants/w2200/" + ref(passwordAlbumSlug, "old").objectKey, "fullscreen JPEG", {
    httpMetadata: { contentType: "image/jpeg" },
  });
  // Store only the selection manifest. The actual bytes belong to the password album.
  const selection = "fixture-selection";
  await bucket.put(
    `manifests/albums/${selection}.json`,
    JSON.stringify({
      slug: selection,
      schemaVersion: 1,
      generatedAt: "2026-09-20T00:00:00Z",
      images: ["old", "not-in-source"].map((id) =>
        Object.assign(ref(selection, id), { capturedAt: "2026-09-20T00:00:00Z" }),
      ),
    }),
  );
  await bucket.put(ref(passwordAlbumSlug, "not-in-source").objectKey, "unlisted bytes");
  await Promise.all(
    ["", "/__site"].map(async (prefix) => {
      const base = prefix + "/r2/albums/";
      const original = base + selection + "/old.jpg";
      const partial = await fetch(original, { Range: "bytes=1-3" });
      assert.equal(partial.status, 206);
      assert.equal(partial.headers.get("content-range"), "bytes 1-3/8");
      const invalid = await fetch(original + "?w=480&f=unknown");
      assert.equal(invalid.status, 400);
      assert.match(invalid.headers.get("cache-control"), /no-store/);
      assert.equal((await fetch(base + passwordAlbumSlug + "/old.jpg?w=1")).status, 404);
      await Promise.all(
        ["", "?w=480", "?w=2200&f=auto"].map(async (suffix) => {
          const [allowed, excluded, privatePath, missing] = await Promise.all([
            fetch(base + selection + "/old.jpg" + suffix),
            fetch(base + selection + "/private.jpg" + suffix),
            fetch(base + passwordAlbumSlug + "/old.jpg" + suffix),
            fetch(base + selection + "/not-in-source.jpg" + suffix),
          ]);
          assert.equal(allowed.status, 200);
          assert.match(allowed.headers.get("cache-control"), /public/);
          for (const rejected of [excluded, privatePath, missing]) {
            assert.equal(rejected.status, 404);
            assert.match(rejected.headers.get("cache-control"), /no-store/);
          }
        }),
      );
    }),
  );
  assert.equal(
    (await fetch("/__invalid-config/r2/albums/fixture-selection/old.jpg?w=480")).status,
    404,
  );
  const detail = await (
    await mf.dispatchFetch("https://pbio.xyz/api/projects/fixture-selection")
  ).json();
  assert.deepEqual(
    detail.sections.flatMap((section) => section.images.map((image) => image.src)),
    [ref(selection, "old").src],
  );
  const selected = ref(selection, "old").src;
  assert.equal((await fetch(selected + "?w=480&f=avif&q=40")).status, 200);
  assert.equal(
    await bucket.head("variants/avif/w480/" + ref(passwordAlbumSlug, "old").objectKey),
    null,
  );
  const fullscreenUrl = "https://pbio.xyz" + selected + "?w=2200&f=auto&q=84";
  const fullscreen = await mf.dispatchFetch(fullscreenUrl, { headers: { Accept: "image/avif" } });
  assert.equal(fullscreen.headers.get("content-type"), "image/jpeg");
  assert.equal(fullscreen.headers.get("vary"), "Accept");
  assert.equal(await fullscreen.text(), "fullscreen JPEG");
  const fullscreenHit = await fetch(selected + "?w=2200&f=auto&q=84", { Accept: "image/avif" });
  assert.equal(fullscreenHit.headers.get("X-Pbio-Image-Cache"), "HIT");
  // Replace the source without changing its timestamp, size or selected bytes.
  // A cached derivative must stop working as soon as either membership changes.
  const sourceKey = `manifests/albums/${passwordAlbumSlug}.json`;
  const source = await (await bucket.get(sourceKey)).text();
  await bucket.put(sourceKey, source.replaceAll("/old.jpg", "/alt.jpg"));
  await fetch("/__purge-source");
  assert.equal((await fetch(selected + "?w=480")).status, 404);
  assert.equal((await fetch("/__site" + selected)).status, 404);
  assert.equal(
    (await mf.dispatchFetch(fullscreenUrl, { headers: { Accept: "image/avif" } })).status,
    404,
  );
  const removed = await (
    await mf.dispatchFetch("https://pbio.xyz/api/projects/fixture-selection")
  ).json();
  assert.deepEqual(removed.sections, []);
  await bucket.put(sourceKey, source);
  await fetch("/__purge-source");
  assert.equal((await fetch(selected + "?w=480")).status, 200);
  await bucket.delete("manifests/albums/fixture-selection.json");
  await fetch("/__purge-selection");
  assert.equal((await fetch(selected + "?w=480")).status, 404);
  assert.equal((await fetch("/__site" + selected)).status, 404);
  console.log("Public selections require both manifests and leave private URLs locked: PASS");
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
  const large = await mf.dispatchFetch(`https://pbio.xyz/r2/${generated}?w=2200&f=auto`, {
    headers: avifHeaders,
  });
  assert.equal(await large.text(), "generated avif");
  await bucket.put("variants/w1400/albums/mulimba/fallback.jpg", "smaller JPEG");
  const smaller = await mf.dispatchFetch(
    "https://pbio.xyz/r2/albums/mulimba/fallback.jpg?w=2200&f=auto",
    {
      headers: avifHeaders,
    },
  );
  assert.equal(smaller.headers.get("X-Pbio-Image-Fallback"), "jpeg");
  assert.equal(await smaller.text(), "smaller JPEG");
  const explicit = await fetch("/r2/albums/mulimba/fallback.jpg?w=2200&f=avif");
  assert.equal(explicit.status, 404);
  console.log("Fullscreen JPEG, on-demand transform and 1400 fallback: PASS");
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
  const gallery = await mf.dispatchFetch("https://pbio.xyz/api/projects/mulimba");
  assert.equal((await gallery.json()).sections[0].images.length, 5);
  // A real stored variant outside the public manifest must still be unavailable.
  await bucket.put("variants/w480/albums/mulimba/unknown.jpg", "unlisted fixture");
  assert.equal((await fetch("/r2/albums/mulimba/unknown.jpg?w=480")).status, 404);
  await fetch("/__revoke-public");
  await Promise.all(
    ["mulimba", unlistedAlbumSlug].map(async (slug) => {
      const denied = await fetch(`/api/projects/${slug}`);
      assert.equal(denied.status, 404);
      assert.equal(denied.headers.get("Cache-Control"), "private, no-store");
    }),
  );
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
  assert.equal((await fetch("/__duplicate-album" + priv, { Cookie: cookie })).status, 404);
  assert.equal((await fetch("/__duplicate-hash" + priv, { Cookie: cookie })).status, 404);
  const head = await mf.dispatchFetch(`https://pbio.xyz${priv}`, { method: "HEAD" });
  assert.equal(head.status, 404);
  console.log("Authorized private cache HIT retains no-store and anonymous request denied: PASS");
  r = await fetch(privateOriginal);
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

  assert.deepEqual(upload.parseArgs(["--", "--only", "first,second"]).only, ["first", "second"]);
  const trackedIds = new Set(["first", "second"]);
  const existing = { first: {}, second: {}, stale: {} };
  const pruned = { ...existing };
  assert.deepEqual(upload.pruneUntrackedPosters(pruned, trackedIds), ["stale"]);
  const guard = (next, prune) => upload.assertPosterMapGuard({ existing, next, prune, trackedIds });
  guard(pruned, true);
  assert.throws(() => guard({ first: {} }, true), /still in/);
  assert.throws(() => guard(pruned, false), /without --prune/);
  assert.throws(() => guard({ ...existing, unknown: {} }, false), /not in config/);
  for (const bad of ["foo-", "Foo", "a--b", "../x", ""]) {
    assert.throws(
      () => upload.assertTrackerIds([bad], trackedIds, "--only"),
      /not a tracker id slug/,
      bad,
    );
  }
  assert.throws(() => upload.assertTrackerIds(["unknown"], trackedIds, "--only"), /not in config/);
  assert.throws(() => upload.assertTrackerIds(["first", "first"], trackedIds, "ids"), /duplicate/);
  assert.throws(() => upload.parseArgs(["--only", "--prune"]), /--only/);
  assert.throws(() => upload.parseArgs(["--only"]), /--only/);
  assert.throws(() => upload.parseArgs(["--ids", "ids.json"]), /--ids/);
  console.log("Poster map rejects invalid ids and dropping tracked posters: PASS");
} finally {
  await mf.dispose();
}
