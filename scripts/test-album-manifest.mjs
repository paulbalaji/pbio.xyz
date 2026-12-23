import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import test from "node:test";
import sharp from "sharp";
import { jpegWidthsFor, writeJpegVariant } from "./lib/album-jpeg.mjs";

test("only oversized originals need a stored fullscreen JPEG", async (t) => {
  assert.deepEqual(jpegWidthsFor(19_999_999), [480, 900, 1400]);
  assert.deepEqual(jpegWidthsFor(20_000_000), [480, 900, 1400, 2200]);
  await mkdir("tmp", { recursive: true });
  const dir = await mkdtemp("tmp/fullscreen-test-");
  t.after(() => rm(dir, { recursive: true, force: true }));
  const original = await sharp({
    create: { width: 3000, height: 2400, channels: 3, background: "green" },
  })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toBuffer();
  const dest = join(dir, "fullscreen.jpg");
  await writeJpegVariant(original, 2200, dest);
  const image = await sharp(dest).metadata();
  assert.equal(image.format, "jpeg");
  assert.equal(image.width, 2200);
  assert.equal(image.height, 2750);
  assert.equal(image.exif, undefined);
  await writeJpegVariant(original, 1400, dest);
  const grid = await sharp(dest).metadata();
  assert.equal(grid.width, 1120);
  assert.equal(grid.height, 1400);
});

test(
  "local manifests keep metadata aligned across batches and scope uploads",
  { skip: process.platform !== "darwin" },
  async (t) => {
    await mkdir("tmp", { recursive: true });
    const cwd = await mkdtemp("tmp/manifest-test-");
    t.after(() => rm(cwd, { recursive: true, force: true }));
    await mkdir(join(cwd, "config"));
    const sources = [65, 32, 31].map((count, i) => ({
      slug: "test-" + i,
      title: "Test",
      directory: "photos-" + i,
      count,
      excludeOriginalNames: ["excluded.jpg"],
    }));
    const expected = new Map();
    await Promise.all(
      sources.map(async ({ slug, directory, count }) => {
        const folder = join(cwd, directory);
        await mkdir(folder);
        await writeFile(join(folder, "excluded.jpg"), "excluded");
        await Promise.all(
          Array.from({ length: count }, async (_, i) => {
            const width = 120 + i,
              height = 200 + i;
            const buffer = await sharp({
              create: { width, height, channels: 3, background: "green" },
            })
              .jpeg()
              .toBuffer();
            const file = join(folder, i + " photo.jpg");
            await writeFile(file, buffer);
            const seconds = 1600000000 - i * 3600;
            await utimes(file, seconds, seconds);
            const digest = createHash("sha256").update(buffer).digest("hex").slice(0, 24);
            expected.set(`albums/${slug}/${digest}.jpg`, {
              width,
              height,
              capturedAt: new Date(seconds * 1000).toISOString().replace(".000Z", "Z"),
            });
          }),
        );
      }),
    );
    await writeFile(join(cwd, "config/album-sources.local.json"), JSON.stringify(sources));
    const start = performance.now();
    execFileSync(
      process.execPath,
      [resolve("scripts/build-album-manifest.mjs"), "--local-only", "--upload-slug", "test-2"],
      { cwd },
    );
    t.diagnostic(`128 photos: ${Math.round(performance.now() - start)} ms`);
    const json = async (path) => JSON.parse(await readFile(join(cwd, "tmp", path), "utf8"));
    await Promise.all(
      sources.map(async ({ slug, count }) => {
        const { images } = await json("album-manifests/" + slug + ".json");
        assert.equal(images.length, count);
        for (const { objectKey, width, height, capturedAt } of images) {
          assert.deepEqual({ width, height, capturedAt }, expected.get(objectKey));
          expected.delete(objectKey);
        }
      }),
    );
    assert.equal(expected.size, 0);
    const plan = await json("album-upload-plan.json");
    assert.equal(plan.objects.length, 31);
    assert.ok(plan.objects.every((o) => o.objectKey.startsWith("albums/test-2/")));
    assert.deepEqual(
      plan.manifests.map((m) => m.objectKey),
      ["manifests/albums/test-2.json"],
    );
  },
);
