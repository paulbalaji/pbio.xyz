import assert from "node:assert/strict";
import worker from "../scheduled/reconcile-albums/index.ts";
import { getRuntimeAlbums } from "../shared/albums/config.ts";
import { preGeneratedImageWidths } from "../shared/images/variants.ts";

const { slug, prefix: albumPrefix } = getRuntimeAlbums({})[0];
const generatedAt = "2026-01-01T00:00:00Z";
const images = Array.from({ length: 180 }, (_, i) => {
  const objectKey = albumPrefix + i + ".jpg";
  return {
    objectKey,
    src: "/r2/" + objectKey,
    alt: "test",
    capturedAt: generatedAt,
    width: 100,
    height: 100,
  };
});
const keys = images.map((image) => image.objectKey);
const objects = new Set([
  ...keys,
  ...preGeneratedImageWidths.flatMap((width) => keys.map((k) => "variants/w" + width + "/" + k)),
]);
async function audit({ size = 180, sourceLimit = 1000, shortPage = false } = {}) {
  let heads = 0,
    lists = 0;
  const bucket = {
    async list({ prefix, limit = 1000 }) {
      lists++;
      const matching = [...objects].filter((key) => key.startsWith(prefix));
      const page = matching.slice(0, shortPage && prefix.startsWith("variants/") ? 5 : limit);
      return {
        objects: page.map((key) => ({ key })),
        truncated: page.length < matching.length,
        cursor: "next",
      };
    },
    async get(key) {
      if (key !== "manifests/albums/" + slug + ".json") return null;
      return { json: async () => ({ schemaVersion: 1, generatedAt, slug, images }) };
    },
    async head(key) {
      heads++;
      return key.startsWith("variants/avif/") || objects.has(key) ? { key } : null;
    },
  };
  const response = await worker.fetch(
    new Request("https://example.org/reconcile?dryRun=true&maxImages=" + size, {
      headers: { Authorization: "Bearer test" },
    }),
    { PHOTO_BUCKET: bucket, RECONCILE_TOKEN: "test", SOURCE_SCAN_LIMIT: String(sourceLimit) },
  );
  const { summary, results } = await response.json();
  assert.equal(summary.auditedImages, size);
  console.log({ size, sourceLimit, shortPage, heads, lists, missing: summary.missingVariants });
  return { heads, lists, result: results[0] };
}
const full = await audit();
assert.equal(full.result.missingVariants, 0);
assert.equal(full.heads, 6);
assert.equal(full.lists, 4);
const small = await audit({ size: 10 });
assert.equal(small.lists, 1);
assert.equal(small.heads, 36);
objects.delete(keys[110]);
objects.delete("variants/w480/" + keys[130]);
await Promise.all(
  [
    [0, 0],
    [5, 1],
    [1000, 4],
  ].map(async ([sourceLimit, expectedLists]) => {
    const { result, lists } = await audit({ sourceLimit, shortPage: true });
    assert.equal(lists, expectedLists);
    assert.deepEqual(result.missingOriginals, [keys[110]]);
    assert.equal(result.missingVariants, 1);
    assert.equal(result.skippedVariants, 1);
  }),
);
