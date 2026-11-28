// Resize tracker posters, upload them to the private R2 bucket and rewrite config/tracker-posters.ts.
//
//   pnpm tracker:posters:upload                       # every tracked id with a source image
//   pnpm tracker:posters:upload -- --only dune,heat   # just these tracked ids
//   pnpm tracker:posters:upload -- --prune            # also drop ids no longer in entries.json
//   pnpm tracker:posters:upload -- --dry-run
//
// Targets are always ids from config/tracker/entries.json; a source file is `<id>.<ext>` in
// tmp/tracker-posters-source/ (override with --source) and anything else is ignored. The source
// folder is an ingest input only; this script never deletes it. Ids without a source file keep
// their existing map entry. `--prune` always compares against the full entries.json id set.
/* eslint-disable no-await-in-loop -- posters render and upload one at a time on purpose. */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, realpathSync } from "node:fs";
import { mkdir, readFile, readdir, rename, stat, unlink, writeFile } from "node:fs/promises";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs as parseCliArgs } from "node:util";
import sharp from "sharp";
import { putR2Object } from "./lib/r2-objects.mjs";
import {
  trackerPosterBaseWidth,
  trackerPosterFormats,
  trackerPosterPrefix,
  trackerPosterVariantKey,
  trackerPosterWidths,
} from "../shared/images/tracker-poster-keys.ts";

// Poster keys hash only `pipelineVersion` and the source bytes, so every setting that shapes the
// renditions is fingerprinted and pinned to the current version. If the fingerprint changes (new
// width rung, format, encoder or resize option), bump `pipelineVersion` and pin the new
// fingerprint: that re-keys every poster on the next full upload. Never re-pin an existing version.
export const pipelineVersion = "tracker-posters-v1";
export const pinnedPipelineFingerprint = "dd357a2c55c522cd";
export const pipelineSettings = {
  baseWidth: trackerPosterBaseWidth,
  encoders: {
    avif: { effort: 5, quality: 55 },
    webp: { effort: 5, quality: 80 },
  },
  formats: [...trackerPosterFormats],
  resize: { withoutEnlargement: true },
  rotate: true,
  sourceFailOn: "error",
  widths: [...trackerPosterWidths],
};
// Mirrors the entry id rule in config/tracker/schema.ts (parseEntry).
export const trackerIdPattern = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const bucket = "photo-gallery-weur";
const mapPath = "config/tracker-posters.ts";
const entriesPath = "config/tracker/entries.json";
const outputDir = "tmp/tracker-posters/out";
const imageExtensions = new Set([".avif", ".jpeg", ".jpg", ".png", ".webp"]);
const putAttempts = 3;
const putTimeoutMs = 120000;

const stableJson = (value) => {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .toSorted()
      .map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
};

export const computePipelineFingerprint = (settings = pipelineSettings) =>
  createHash("sha256").update(stableJson(settings)).digest("hex").slice(0, 16);

export const assertPipelineFingerprint = (
  settings = pipelineSettings,
  pinned = pinnedPipelineFingerprint,
) => {
  const actual = computePipelineFingerprint(settings);

  if (actual !== pinned) {
    throw new Error(
      `Poster render settings changed (fingerprint ${actual}, ${pipelineVersion} is pinned to ${pinned}). ` +
        "Keys only hash pipelineVersion and source bytes, so unchanged ids would skip and new renditions 404. " +
        "Bump pipelineVersion (re-keys every poster on the next full run) and pin the new fingerprint.",
    );
  }

  return actual;
};

export const assertTrackerIds = (ids, trackedIds, label) => {
  const invalid = ids.filter((id) => typeof id !== "string" || !trackerIdPattern.test(id));
  if (invalid.length > 0) {
    throw new Error(`${label}: not a tracker id slug: ${invalid.map(String).join(", ")}`);
  }

  const untracked = ids.filter((id) => !trackedIds.has(id));
  if (untracked.length > 0) {
    throw new Error(`${label}: not in ${entriesPath}: ${untracked.join(", ")}`);
  }

  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  if (duplicates.length > 0) {
    throw new Error(`${label}: duplicate ids: ${[...new Set(duplicates)].join(", ")}`);
  }
};

// `pnpm tracker:posters:upload -- --only x` forwards the `--` separator, so drop it first.
export const parseArgs = (argv) => {
  const { values } = parseCliArgs({
    args: argv.filter((arg) => arg !== "--"),
    options: {
      "dry-run": { type: "boolean", default: false },
      only: { type: "string" },
      prune: { type: "boolean", default: false },
      source: { type: "string" },
    },
  });
  const only = values.only
    ?.split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  return { dryRun: values["dry-run"], only, prune: values.prune, source: values.source };
};

// `--prune` keeps every id still in entries.json, whatever subset this run rendered.
export const pruneUntrackedPosters = (map, trackedIds) => {
  const dropped = Object.keys(map).filter((id) => !trackedIds.has(id));
  for (const id of dropped) delete map[id];
  return dropped;
};

// The map is the image Workers' allowlist: never write one that loses a tracked id, drops anything
// without `--prune`, or gains an id that entries.json does not know about.
export const assertPosterMapGuard = ({ existing, next, trackedIds, prune }) => {
  const dropped = Object.keys(existing).filter((id) => !Object.hasOwn(next, id));
  const droppedTracked = dropped.filter((id) => trackedIds.has(id));

  if (droppedTracked.length > 0) {
    throw new Error(
      `Refusing to drop posters for ids still in ${entriesPath}: ${droppedTracked.join(", ")}`,
    );
  }
  if (dropped.length > 0 && !prune) {
    throw new Error(`Refusing to drop posters without --prune: ${dropped.join(", ")}`);
  }

  const added = Object.keys(next).filter(
    (id) => !Object.hasOwn(existing, id) && !trackedIds.has(id),
  );
  if (added.length > 0) {
    throw new Error(`Refusing to add posters for ids not in ${entriesPath}: ${added.join(", ")}`);
  }
};

const readTrackedIds = async () => {
  const entries = JSON.parse(await readFile(entriesPath, "utf8"));
  if (!Array.isArray(entries)) throw new Error(`${entriesPath} must contain a JSON array.`);
  return new Set(entries.map(({ id }) => id));
};

const readExistingMap = async () => {
  if (!existsSync(mapPath)) return {};
  const module = await import(`../${mapPath}?t=${Date.now()}`);
  return { ...module.trackerPosters };
};

// Source file stem -> path, e.g. `dune.jpg` -> dune.
const sourceFilesById = async (sourceDir) => {
  if (!existsSync(sourceDir)) return new Map();
  const names = (await readdir(sourceDir)).filter((name) =>
    imageExtensions.has(extname(name).toLowerCase()),
  );
  const sources = new Map();
  for (const name of names.toSorted()) {
    const id = name.slice(0, -extname(name).length);
    if (sources.has(id)) throw new Error(`Two source files for "${id}": keep one of them.`);
    sources.set(id, join(sourceDir, name));
  }
  return sources;
};

const posterKey = (id, bytes) =>
  `${trackerPosterPrefix}${id}-${createHash("sha256").update(pipelineVersion).update(bytes).digest("hex").slice(0, 8)}.webp`;

const sharpFormatName = (format) => (format === "avif" ? "heif" : format);

// A cached render is reused only if it fully decodes as the expected format and width, so a file
// truncated by a crash (header intact, pixels missing) is re-rendered instead of uploaded.
const validCachedRender = async (localPath, { format, width }) => {
  try {
    if ((await stat(localPath)).size === 0) return undefined;
    const metadata = await sharp(localPath, { failOn: "error" }).metadata();
    if (metadata.format !== sharpFormatName(format) || metadata.width !== width) return undefined;
    await sharp(localPath, { failOn: "error" }).raw().toBuffer();
    return { height: metadata.height, width: metadata.width };
  } catch {
    return undefined;
  }
};

// Every R2 object for a poster: the base key (the w720 WebP) plus its width/format variants.
const posterObjects = (key) =>
  pipelineSettings.formats.flatMap((format) =>
    pipelineSettings.widths.map((width) => ({
      format,
      key: trackerPosterVariantKey(key, width, format),
      width,
    })),
  );

const renderPoster = async (id, bytes) => {
  const key = posterKey(id, bytes);
  const source = await sharp(bytes, { failOn: pipelineSettings.sourceFailOn }).metadata();
  const sourceWidth = (source.orientation ?? 1) >= 5 ? source.height : source.width;
  const objects = [];
  let base;

  for (const { format, key: objectKey, width } of posterObjects(key)) {
    const localPath = join(outputDir, objectKey);
    const expectedWidth = Math.min(width, sourceWidth);
    // Output paths embed the content hash, so an earlier (e.g. --dry-run) render is reused.
    let rendition = await validCachedRender(localPath, { format, width: expectedWidth });

    if (!rendition) {
      if (existsSync(localPath)) await unlink(localPath);
      let image = sharp(bytes, { failOn: pipelineSettings.sourceFailOn });
      if (pipelineSettings.rotate) image = image.rotate();
      image = image.resize({ width, ...pipelineSettings.resize });
      image = image[format](pipelineSettings.encoders[format]);
      const { data, info } = await image.toBuffer({ resolveWithObject: true });

      if (info.width !== expectedWidth || data.length === 0) {
        throw new Error(`Unexpected ${format} w${width} rendition for ${id}.`);
      }

      // Write then rename so an interrupted run never leaves a partial file at the final path.
      const tempPath = `${localPath}.${process.pid}.tmp`;
      await mkdir(dirname(localPath), { recursive: true });
      await writeFile(tempPath, data);
      await rename(tempPath, localPath);
      rendition = { height: info.height, width: info.width };
    }

    if (objectKey === key) base = rendition;
    objects.push({ contentType: `image/${format}`, key: objectKey, localPath });
  }

  if (!base || base.width > trackerPosterBaseWidth) {
    throw new Error(`Unexpected base rendition for ${id}.`);
  }

  return { entry: { key, width: base.width, height: base.height }, objects };
};

// One R2 object put per object, with a timeout and a couple of plain retries.
export const putObject = async ({ contentType, key, localPath }, putOnce = putR2Object) => {
  let lastError;
  for (let attempt = 1; attempt <= putAttempts; attempt += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop
      await putOnce({
        bucket,
        key,
        localPath,
        contentType,
        timeoutMs: putTimeoutMs,
      });
      return;
    } catch (error) {
      lastError = error;
      console.warn(`put ${key} failed (${attempt}/${putAttempts})`);
    }
  }

  throw new Error(`Could not upload ${key}: ${lastError.message}`);
};

const writeMap = async (map) => {
  const lines = Object.keys(map)
    .toSorted()
    .map((id) => {
      const { key, width, height } = map[id];
      return `  ${JSON.stringify(id)}: { key: ${JSON.stringify(key)}, width: ${width}, height: ${height} },`;
    });
  const source = `// Generated by scripts/upload-tracker-posters.mjs. Do not edit by hand; see RUNBOOK.md.
// Keys are content-hashed R2 objects served (allowlisted) at /r2/<key> by the image Workers.
export type TrackerPoster = { key: string; width: number; height: number };

export const trackerPosters: Record<string, TrackerPoster> = {
${lines.join("\n")}
};
`;

  await writeFile(mapPath, source);
  const oxfmt = fileURLToPath(new URL("../node_modules/oxfmt/bin/oxfmt", import.meta.url));
  const formatted = spawnSync(process.execPath, [oxfmt, "--write", mapPath], { stdio: "inherit" });
  if (formatted.status !== 0) throw new Error(`oxfmt exited ${formatted.status} for ${mapPath}`);
};

const main = async () => {
  const args = parseArgs(process.argv.slice(2));
  const fingerprint = assertPipelineFingerprint();
  const trackedIds = await readTrackedIds();
  const sources = await sourceFilesById(args.source ?? "tmp/tracker-posters-source");
  const existing = await readExistingMap();

  if (args.only) assertTrackerIds(args.only, trackedIds, "--only");
  const targets = args.only ?? [...trackedIds];
  const next = { ...existing };
  const objects = [];
  const missing = [];
  let rendered = 0;
  let unchanged = 0;

  for (const id of targets) {
    const sourcePath = sources.get(id);
    if (!sourcePath) {
      if (!existing[id]) missing.push(id);
      continue;
    }

    const bytes = await readFile(sourcePath);
    // The map is only rewritten after every rendition uploaded, so a matching key is complete.
    if (existing[id]?.key === posterKey(id, bytes)) {
      unchanged += 1;
      continue;
    }

    const poster = await renderPoster(id, bytes);
    next[id] = poster.entry;
    objects.push(...poster.objects);
    rendered += 1;
  }

  const pruned = args.prune ? pruneUntrackedPosters(next, trackedIds) : [];
  assertPosterMapGuard({ existing, next, prune: args.prune, trackedIds });

  console.log(
    `Posters (${pipelineVersion}, settings ${fingerprint}): ${rendered} rendered, ${unchanged} unchanged, ${pruned.length} pruned, ${Object.keys(next).length} in map; ${objects.length} objects to upload.`,
  );
  const ignored = [...sources.keys()].filter((id) => !trackedIds.has(id));
  if (ignored.length > 0) {
    console.log(`Ignored ${ignored.length} source files whose names are not tracked ids.`);
  }
  if (missing.length > 0) {
    console.warn(`No source image and no existing poster for: ${missing.join(", ")}`);
  }
  const untracked = Object.keys(next).filter((id) => !trackedIds.has(id));
  if (untracked.length > 0) {
    console.warn(`Posters for ids no longer tracked (use --prune): ${untracked.join(", ")}`);
  }
  if (pruned.length > 0) {
    // Dropping a key from the map revokes it at the Workers immediately, but the R2 objects remain.
    const leftovers = pruned.flatMap((id) => posterObjects(existing[id].key).map(({ key }) => key));
    console.log(
      `Pruned ids keep their R2 objects; for a real takedown delete these from ${bucket}:\n  ${leftovers.join("\n  ")}`,
    );
  }

  if (args.dryRun) return;

  for (const [index, object] of objects.entries()) {
    // eslint-disable-next-line no-await-in-loop
    await putObject(object);
    console.log(`${index + 1}/${objects.length} ${object.key}`);
  }
  await writeMap(next);
  console.log(`Wrote ${mapPath}. Deploy workers/images so pbio.xyz/r2/* allows the new keys.`);
};

// Importable (for scripts/test-image-cache.mjs) without running an upload.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
