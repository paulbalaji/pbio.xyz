import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import siteConfig from "../cloudflare.config.ts";
import imageConfig from "../workers/images/cloudflare.config.ts";
import reconcileConfig from "../scheduled/reconcile-albums/cloudflare.config.ts";
import redirectConfig from "../workers/www-redirect/cloudflare.config.ts";
import redirectWorker from "../workers/www-redirect/index.ts";

for (const mode of [undefined, "development", "production", "preview", "prod"]) {
  const { worker } = siteConfig({ mode, isPreview: false });
  const production = mode === "prod";
  assert.equal(worker.name, production ? "pbio-xyz-site" : "pbio-xyz-site-preview");
  assert.deepEqual(
    worker.triggers,
    production ? [{ type: "fetch", pattern: "pbio.xyz/*", zone: "pbio.xyz" }] : [],
  );
  assert.deepEqual(worker.cache, { enabled: true, crossVersionCache: false });
  assert.equal(worker.env.PHOTO_BUCKET.name, "photo-gallery-weur");
  assert.equal(worker.env.IMAGE_SERVICE.worker, "pbio-xyz-images");
  assert.equal(worker.env.WEB_VITALS.name, "pbio_web_vitals");
  assert.equal(worker.env.ALBUM_AUTH_SECRET.type, "secret");
  assert.equal(worker.env.ALBUM_PASSWORD_HASHES.type, "secret");
  assert.equal(worker.env.PRIVATE_ALBUMS.type, "secret");
  assert.deepEqual(worker.env.ALBUM_AUTH_RATE_LIMIT, {
    type: "rate-limit",
    namespace: production ? "1001" : "1002",
    simple: { limit: 5, period: 60 },
  });
  assert.equal(worker.previewUrls, false);
}
assert.equal(imageConfig.worker.cache.enabled, false);
assert.equal(imageConfig.worker.env.ALBUM_AUTH_SECRET.type, "secret");
assert.equal(imageConfig.worker.env.ALBUM_PASSWORD_HASHES.type, "secret");
assert.equal(imageConfig.worker.env.PRIVATE_ALBUMS.type, "secret");
assert.equal(reconcileConfig.worker.env.PRIVATE_ALBUMS.type, "secret");
for (const { env } of [
  siteConfig({ mode: "prod", isPreview: false }).worker,
  imageConfig.worker,
  reconcileConfig.worker,
]) {
  assert.equal(env.PRIVATE_ALBUMS_2.type, "secret");
  assert.equal(env.PRIVATE_ALBUMS_3.type, "secret");
  if (env !== reconcileConfig.worker.env) assert.equal(env.ALBUM_PASSWORD_HASHES_2.type, "secret");
}
assert.deepEqual(imageConfig.worker.triggers, [
  { type: "fetch", pattern: "pbio.xyz/r2/*", zone: "pbio.xyz" },
]);
assert.deepEqual(reconcileConfig.worker.triggers, [
  { type: "scheduled", schedule: "2,17,32,47 * * * *" },
]);
assert.deepEqual(redirectConfig.worker.triggers, [
  { type: "fetch", pattern: "www.pbio.xyz/*", zone: "pbio.xyz" },
]);
assert.equal(redirectConfig.worker.workersDev, false);
for (const { worker } of [imageConfig, reconcileConfig, redirectConfig]) {
  assert.equal(worker.previewUrls, false);
}
console.log("Worker targets, routes, bindings, schedules, and cache policies: PASS");

for (const [path, expected] of [
  ["/projects?x=1", "https://pbio.xyz/projects?x=1"],
  ["//evil.example/x", "https://pbio.xyz//evil.example/x"],
  ["/%2F%2Fevil.example", "https://pbio.xyz/%2F%2Fevil.example"],
  ["///evil.example?next=//evil.example", "https://pbio.xyz///evil.example?next=//evil.example"],
]) {
  const response = redirectWorker.fetch(new Request(`https://www.pbio.xyz${path}`));
  assert.equal(response.status, 308);
  assert.equal(response.headers.get("Location"), expected);
}
console.log("www redirect keeps the canonical host for double-slash and encoded paths: PASS");

// Exercise real cf argument parsing and byte handling without credentials or remote writes.
const directory = resolve("tmp/cf-cli-tests");
await mkdir(directory, { recursive: true });
const body = Buffer.from([0, 1, 127, 128, 255, 10, 13]);
const file = resolve(directory, "object.bin");
await writeFile(file, body);
const cli = fileURLToPath(new URL("../node_modules/cf/bin/cf", import.meta.url));
const run = (args) =>
  execFileSync(process.execPath, [cli, "r2", "objects", ...args], {
    timeout: 30_000,
    stdio: ["ignore", "pipe", "pipe"],
  });
const target = ["test/nested/object.bin", "--bucket-name", "cli-migration-test"];
const local = ["--local", "--persist-to", directory];
run(["put", ...target, "--file", file, "--content-type", "application/octet-stream", ...local]);
assert.deepEqual(run(["get", ...target, ...local]), body);
await writeFile(file, '{"slug":"test","images":[]}\n');
run(["put", ...target, "--file", file, "--content-type", "application/json", ...local]);
assert.deepEqual(run(["get", ...target, ...local]), await readFile(file));
console.log("cf R2 binary and JSON put/get round trips with nested keys and overwrite: PASS");
