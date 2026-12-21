import assert from "node:assert/strict";
import test from "node:test";
import worker from "../scheduled/reconcile-albums/index.ts";
import { getRuntimeAlbums } from "../shared/albums/config.ts";
import { getAlbumManifestKey } from "../shared/albums/manifest.ts";

const [first, second] = getRuntimeAlbums({});
const generatedAt = "2026-01-01T00:00:00Z";

const exercise = async ({ firstManifest, count = 2, dryRun = false } = {}) => {
  const album = firstManifest ? second : first;
  const images = Array.from({ length: count }, (_, i) => {
    const objectKey = album.prefix + i + ".jpg";
    return {
      objectKey,
      src: "/r2/" + objectKey,
      alt: "test",
      capturedAt: generatedAt,
      width: 100,
      height: 100,
    };
  });
  const writes = [];
  const env = {
    SOURCE_SCAN_LIMIT: "0",
    RECONCILE_TOKEN: "test",
    PHOTO_BUCKET: {
      async get(key) {
        if (firstManifest && key === getAlbumManifestKey(first)) return { json: firstManifest };
        if (key === getAlbumManifestKey(album))
          return {
            json: async () => ({ schemaVersion: 1, generatedAt, slug: album.slug, images }),
          };
        return key.startsWith(album.prefix) ? { body: key } : null;
      },
      async head(key) {
        return !firstManifest && key.startsWith("variants/") ? null : { key };
      },
      async put(key) {
        writes.push(key);
      },
    },
    IMAGES: {
      input(key) {
        if (key === images[0].objectKey) throw new Error("bad source");
        return {
          transform: () => ({
            output: async () => ({
              response: () => new Response("ok"),
              contentType: () => "image/jpeg",
            }),
          }),
        };
      },
    },
    IMAGE_SERVICE: { fetch: async () => new Response("ok") },
  };
  const response = await worker.fetch(
    new Request(`https://example.org/reconcile?limit=5&maxImages=${count}&dryRun=${dryRun}`, {
      headers: { Authorization: "Bearer test" },
    }),
    env,
  );
  return { ...(await response.json()), writes };
};

test("invalid JSON reports a stale manifest and advances to the next album", async () => {
  const { results, summary, writes, nextCursor } = await exercise({
    firstManifest: async () => JSON.parse("private-data"),
    count: 1,
  });
  assert.deepEqual(results[0].manifestCriticalIssues, ["manifest is not valid JSON"]);
  assert.equal(summary.staleManifests, 1);
  assert.equal(summary.auditedImages, 1);
  assert.equal(nextCursor.albumIndex, 2);
  assert.deepEqual(writes, ["state/reconcile-albums/cursor.json"]);
});

test("manifest body read failures still abort reconciliation", async () => {
  await assert.rejects(
    exercise({
      firstManifest: async () => {
        throw new Error("read failure");
      },
    }),
    /read failure/,
  );
});

test("a failing eager image shares the budget with later images", async () => {
  const { summary, writes } = await exercise();
  console.log({
    generated: summary.generatedVariants,
    failures: summary.transformFailures,
    skipped: summary.skippedVariants,
  });
  assert.equal(summary.generatedVariants, 4);
  assert.equal(summary.transformFailures, 1);
  assert.equal(summary.skippedVariants, 7);
  assert.equal(writes.filter((key) => key.startsWith("variants/")).length, 4);
  const lone = await exercise({ count: 1 });
  assert.equal(lone.summary.transformFailures, 5);
  assert.equal(lone.summary.skippedVariants, 1);
  const dry = await exercise({ dryRun: true });
  assert.equal(dry.summary.skippedVariants, 12);
  assert.deepEqual(dry.writes, []);
});
