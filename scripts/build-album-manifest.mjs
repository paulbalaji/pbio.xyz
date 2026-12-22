import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join, resolve as resolvePath } from "node:path";
import { execFileSync } from "node:child_process";
import sharp from "sharp";
import { albumCovers } from "../config/album-covers.ts";
import { getR2Object } from "./lib/r2-objects.mjs";

const albumSourcesPath = "config/album-sources.local.json";
const imageExtensions = new Set([".jpg", ".jpeg"]);
const manifestSchemaVersion = 1;
const variantWidths = [480, 900, 1400];
const modernVariantWidths = [480, 900, 1400];
const bucket = process.env.PHOTO_BUCKET ?? "photo-gallery-weur";
const remoteManifestDir = join("tmp", "album-manifests-r2");
const rawArgs = process.argv.slice(2);
const args = new Set(rawArgs);
const valuesForArg = (name) =>
  rawArgs.flatMap((arg, index) => {
    if (arg === name) {
      return rawArgs[index + 1] && !rawArgs[index + 1].startsWith("-") ? [rawArgs[index + 1]] : [];
    }

    if (arg.startsWith(`${name}=`)) {
      return [arg.slice(name.length + 1)];
    }

    return [];
  });
const uploadSlugs = new Set(
  valuesForArg("--upload-slug").flatMap((value) =>
    value
      .split(",")
      .map((slug) => slug.trim())
      .filter(Boolean),
  ),
);
const sourceModes = [
  args.has("--local-only") ? "local-only" : undefined,
  args.has("--remote-only") ? "remote-only" : undefined,
].filter(Boolean);

if (sourceModes.length > 1) {
  throw new Error("Choose only one manifest source mode: --local-only or --remote-only.");
}

const sourceMode = sourceModes[0] ?? "hybrid";
const generateVariants = args.has("--generate-variants");
const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
const albumSources = await readJson(albumSourcesPath).catch((error) => {
  if (error?.code === "ENOENT") {
    throw new Error(`Create ${albumSourcesPath} using the example in RUNBOOK.md.`);
  }

  if (error instanceof SyntaxError) {
    throw new Error(`${albumSourcesPath} must contain valid JSON.`);
  }

  throw error;
});

if (
  !Array.isArray(albumSources) ||
  albumSources.length === 0 ||
  albumSources.some(
    (source) =>
      typeof source?.slug !== "string" ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(source.slug) ||
      typeof source.title !== "string" ||
      typeof source.directory !== "string" ||
      !source.directory ||
      (source.publishCover !== undefined && typeof source.publishCover !== "boolean"),
  )
) {
  throw new Error(
    `${albumSourcesPath} must contain album sources with a slug, title, and directory.`,
  );
}

const knownSlugs = new Set(albumSources.map((source) => source.slug));

if (knownSlugs.size !== albumSources.length) {
  throw new Error(`${albumSourcesPath} contains duplicate album slugs.`);
}

const unknownUploadSlugs = [...uploadSlugs].filter((slug) => !knownSlugs.has(slug));

if (unknownUploadSlugs.length > 0) {
  throw new Error(`Unknown --upload-slug value(s): ${unknownUploadSlugs.join(", ")}`);
}

const shouldUploadSource = (source) => uploadSlugs.size === 0 || uploadSlugs.has(source.slug);

const findImages = async (directory) => {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) {
      // eslint-disable-next-line no-await-in-loop
      files.push(...(await findImages(path)));
      continue;
    }

    if (entry.isFile() && imageExtensions.has(extname(entry.name).toLowerCase())) {
      files.push(path);
    }
  }

  return files.toSorted((a, b) => a.localeCompare(b));
};

const hashFile = (path) =>
  new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(path);

    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex")));
  });

const readMetadata = (files) => {
  const sips = execFileSync(
    "sips",
    ["-g", "creation", "-g", "pixelWidth", "-g", "pixelHeight", ...files],
    { encoding: "utf8" },
  );
  const mdls = execFileSync("mdls", ["-raw", "-name", "kMDItemContentCreationDate", ...files], {
    encoding: "utf8",
  });
  if (files.length === 1) return [{ sips, mdls }];

  // sips prefixes each record with its absolute path. mdls -raw uses NUL separators.
  // Fall back to single-file reads if either tool reports an unexpected layout.
  const records = sips.split(/\n(?=\/)/);
  const dates = mdls.split("\0");
  if (
    records.length !== files.length ||
    dates.length !== files.length ||
    files.some((file, index) => !records[index].startsWith(resolvePath(file) + "\n"))
  ) {
    return files.flatMap((file) => readMetadata([file]));
  }

  return records.map((record, index) => ({ sips: record, mdls: dates[index] }));
};

const parseSips = (output) => {
  const creation = output.match(/creation:\s*([0-9: ]+)/)?.[1]?.trim();
  const width = Number(output.match(/pixelWidth:\s*(\d+)/)?.[1] ?? 0);
  const height = Number(output.match(/pixelHeight:\s*(\d+)/)?.[1] ?? 0);

  return { creation, width, height };
};

const parseMdlsContentCreation = (output) => {
  if (!output || output === "(null)") {
    return undefined;
  }

  const date = new Date(output);

  if (Number.isNaN(date.valueOf())) {
    return undefined;
  }

  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
};

const toIsoLikeTimestamp = (creation) => {
  if (!creation) {
    return undefined;
  }

  const match = creation.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);

  if (!match) {
    return undefined;
  }

  const [, year, month, day, hour, minute, second] = match;
  return `${year}-${month}-${day}T${hour}:${minute}:${second}`;
};

const captureTimestampFor = (mdls, sipsCreation, fileStat) => {
  const contentCreation = parseMdlsContentCreation(mdls.trim());

  if (contentCreation) {
    return { capturedAt: contentCreation, source: "contentCreation" };
  }

  const sipsTimestamp = toIsoLikeTimestamp(sipsCreation);

  if (sipsTimestamp) {
    return { capturedAt: sipsTimestamp, source: "sipsCreation" };
  }

  return {
    capturedAt: fileStat.mtime.toISOString().replace(/\.\d{3}Z$/, "Z"),
    source: "mtime",
  };
};

const buildAlbum = async (source) => {
  const excludedOriginalNames = new Set(source.excludeOriginalNames ?? []);
  const files = (await findImages(source.directory)).filter(
    (file) => !excludedOriginalNames.has(basename(file)),
  );
  const entries = [];
  const batchSize = 32;
  let metadata;

  for (const [index, file] of files.entries()) {
    const offset = index % batchSize;
    if (offset === 0) metadata = readMetadata(files.slice(index, index + batchSize));
    const { sips, mdls } = metadata[offset];

    // Keep hashing/metadata reads sequential so large album folders do not spike memory.
    // eslint-disable-next-line no-await-in-loop
    const fileStat = await stat(file);
    // eslint-disable-next-line no-await-in-loop
    const digest = await hashFile(file);
    const { creation, width, height } = parseSips(sips);
    const { capturedAt, source: captureSource } = captureTimestampFor(mdls, creation, fileStat);
    const extension =
      extname(file).toLowerCase() === ".jpeg" ? ".jpg" : extname(file).toLowerCase();
    const objectKey = `albums/${source.slug}/${digest.slice(0, 24)}${extension}`;

    entries.push({
      src: `/r2/${objectKey}`,
      objectKey,
      alt: `${source.title} photograph`,
      capturedAt,
      width,
      height,
      localPath: file,
      originalName: basename(file),
      bytes: fileStat.size,
      captureSource,
    });
  }

  const sortedEntries = entries.toSorted((a, b) => {
    const byCaptureTime = a.capturedAt.localeCompare(b.capturedAt);
    return byCaptureTime === 0 ? a.originalName.localeCompare(b.originalName) : byCaptureTime;
  });

  const dedupedEntries = [
    ...new Map(sortedEntries.map((entry) => [entry.objectKey, entry])).values(),
  ];
  const fallbackCount = dedupedEntries.filter(
    (entry) => entry.captureSource !== "contentCreation",
  ).length;

  if (fallbackCount > 0) {
    console.warn(
      `${source.slug}: ${fallbackCount} images used fallback capture metadata instead of content creation time`,
    );
  }

  return dedupedEntries;
};

const toCoverTs = (albumCoverMap) => `export type AlbumImageReference = {
  src: string;
  objectKey: string;
  alt: string;
  width: number;
  height: number;
};

export type AlbumSlug = ${
  Object.keys(albumCoverMap)
    .map((slug) => JSON.stringify(slug))
    .join(" | ") || "never"
};

export const albumCovers = ${JSON.stringify(albumCoverMap, null, 2)} as const satisfies Record<
  AlbumSlug,
  { cover: AlbumImageReference; featured: readonly AlbumImageReference[] }
>;
`;

const formatCoverFile = () => {
  execFileSync("pnpm", ["exec", "oxfmt", "--write", "config/album-covers.ts"], {
    stdio: "ignore",
  });
};

const publicImageReference = ({ src, objectKey, alt, width, height }) => ({
  src,
  objectKey,
  alt,
  width,
  height,
});

const imageByOriginalName = (entries, originalName) =>
  entries.find((entry) => entry.originalName === originalName);

const imageByReference = ({ entries, imagesByObjectKey, manifestImages, reference }) => {
  if (reference.objectKey) {
    return imagesByObjectKey.get(reference.objectKey);
  }

  if (reference.originalName) {
    return imageByOriginalName(entries, reference.originalName);
  }

  if (Number.isInteger(reference.index)) {
    return manifestImages[reference.index];
  }

  return undefined;
};

const variantObjectKey = (width, objectKey) => `variants/w${width}/${objectKey}`;

const variantLocalPath = (width, objectKey) =>
  join("tmp", "album-variants", `w${width}`, objectKey);

const modernVariantObjectKey = (width, objectKey) => `variants/avif/w${width}/${objectKey}`;

const modernVariantLocalPath = (width, objectKey) =>
  join("tmp", "album-variants", "avif", `w${width}`, objectKey);

const fileExists = async (path) => {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if (error?.code === "ENOENT") {
      return false;
    }

    throw error;
  }
};

const getAlbumManifestKey = (source) => `manifests/albums/${source.slug}.json`;

const validateManifest = (source, manifest) => {
  if (!manifest || typeof manifest !== "object") {
    throw new Error(`${source.slug}: remote manifest is not an object`);
  }

  if (manifest.slug !== source.slug) {
    throw new Error(`${source.slug}: remote manifest slug does not match`);
  }

  if (!Array.isArray(manifest.images)) {
    throw new Error(`${source.slug}: remote manifest images is not an array`);
  }

  for (const image of manifest.images) {
    if (
      !image ||
      typeof image !== "object" ||
      typeof image.objectKey !== "string" ||
      !image.objectKey.startsWith(`albums/${source.slug}/`) ||
      image.src !== `/r2/${image.objectKey}`
    ) {
      throw new Error(`${source.slug}: remote manifest contains an invalid image reference`);
    }
  }

  return manifest;
};

const fetchRemoteManifest = async (source) => {
  await mkdir(remoteManifestDir, { recursive: true });

  const localPath = join(remoteManifestDir, `${source.slug}.json`);

  try {
    const manifestBytes = await getR2Object({
      bucket,
      key: getAlbumManifestKey(source),
    });
    await writeFile(localPath, manifestBytes);
  } catch (error) {
    throw new Error(
      `${source.slug}: local directory is unavailable and the R2 manifest could not be fetched.\n${error.message}`,
      { cause: error },
    );
  }

  return validateManifest(source, await readJson(localPath));
};

const manifestFromLocalSource = async (source) => {
  const entries = await buildAlbum(source);
  const manifestImages = entries.map(
    ({
      bytes: _bytes,
      captureSource: _captureSource,
      localPath: _localPath,
      originalName: _originalName,
      ...entry
    }) => entry,
  );

  return {
    entries,
    manifest: {
      generatedAt: new Date().toISOString(),
      images: manifestImages,
      schemaVersion: manifestSchemaVersion,
      slug: source.slug,
    },
    sourceType: "local",
    uploadManifest: true,
  };
};

const manifestForSource = async (source) => {
  if (sourceMode === "remote-only") {
    return {
      entries: [],
      manifest: await fetchRemoteManifest(source),
      sourceType: "remote",
      uploadManifest: false,
    };
  }

  const hasLocalDirectory = await fileExists(source.directory);

  if (hasLocalDirectory) {
    return manifestFromLocalSource(source);
  }

  if (sourceMode === "local-only") {
    throw new Error(`${source.slug}: local source directory does not exist: ${source.directory}`);
  }

  return {
    entries: [],
    manifest: await fetchRemoteManifest(source),
    sourceType: "remote",
    uploadManifest: false,
  };
};

const buildVariant = async (entry, width) => {
  const localPath = variantLocalPath(width, entry.objectKey);
  const existing = await sharp(localPath)
    .metadata()
    .catch(() => undefined);

  if (existing && !existing.exif && !existing.iptc && !existing.xmp && !existing.comments?.length) {
    return {
      contentType: "image/jpeg",
      objectKey: variantObjectKey(width, entry.objectKey),
      localPath,
    };
  }

  await mkdir(dirname(localPath), { recursive: true });
  await sharp(entry.localPath)
    .rotate()
    .resize(width, width, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true })
    .toFile(localPath);

  return {
    contentType: "image/jpeg",
    objectKey: variantObjectKey(width, entry.objectKey),
    localPath,
  };
};

const buildModernVariant = async (entry, width) => {
  const localPath = modernVariantLocalPath(width, entry.objectKey);
  const existingVariant = await fileExists(localPath);
  const isSingleImageAvif = async () => {
    const contents = await readFile(localPath);
    let av1ItemCount = 0;
    let offset = contents.indexOf("av01");

    while (offset !== -1) {
      av1ItemCount += 1;
      offset = contents.indexOf("av01", offset + 1);
    }

    return (
      contents.subarray(4, 12).toString("ascii") === "ftypavif" &&
      !contents.includes(Buffer.from("grid")) &&
      av1ItemCount === 1
    );
  };
  const existingVariantIsSafe = existingVariant && (await isSingleImageAvif());

  if (!existingVariantIsSafe) {
    await mkdir(dirname(localPath), { recursive: true });
    await sharp(entry.localPath)
      .rotate()
      .resize(width, width, {
        fit: "inside",
        withoutEnlargement: true,
      })
      .avif({
        chromaSubsampling: "4:2:0",
        effort: 5,
        quality: 78,
      })
      .toFile(localPath);
  }

  // Chromium can download tiled AVIF grid items successfully yet never paint
  // them. Keep publish-time variants single-image so a successful response is
  // also a reliably decodable browser image.
  if (!(await isSingleImageAvif())) {
    throw new Error(`Refusing malformed or tiled AVIF variant: ${localPath}`);
  }

  return {
    contentType: "image/avif",
    objectKey: modernVariantObjectKey(width, entry.objectKey),
    localPath,
  };
};

const main = async () => {
  const albumCoverMap = { ...albumCovers };
  const uploadsByKey = new Map();
  const variantUploadsByKey = new Map();
  const manifests = [];
  const manifestFiles = [];

  console.log(
    `albums:manifest using ${sourceMode} source mode; variants ${
      generateVariants ? "enabled" : "skipped"
    }`,
  );

  for (const source of albumSources) {
    // Build one album at a time so progress and failures map cleanly to source folders.
    // eslint-disable-next-line no-await-in-loop
    const { entries, manifest, sourceType, uploadManifest } = await manifestForSource(source);
    const manifestImages = manifest.images;
    const shouldUpload = shouldUploadSource(source);

    manifestFiles.push({
      localPath: `tmp/album-manifests/${source.slug}.json`,
      manifest,
    });

    const imagesByObjectKey = new Map(manifestImages.map((image) => [image.objectKey, image]));
    const cover =
      imageByReference({
        entries,
        imagesByObjectKey,
        manifestImages,
        reference: {
          index: source.coverIndex,
          objectKey: source.coverObjectKey,
          originalName: source.coverOriginalName,
        },
      }) ?? manifestImages[0];

    if (!cover) {
      throw new Error(`${source.slug}: configured cover image was not found`);
    }

    const featured = (
      source.featuredObjectKeys?.map((objectKey) =>
        imageByReference({
          entries,
          imagesByObjectKey,
          manifestImages,
          reference: { objectKey },
        }),
      ) ??
      source.featuredOriginalNames?.map((originalName) =>
        imageByReference({
          entries,
          imagesByObjectKey,
          manifestImages,
          reference: { originalName },
        }),
      ) ??
      (source.featuredIndexes ?? []).map((index) =>
        imageByReference({
          entries,
          imagesByObjectKey,
          manifestImages,
          reference: { index },
        }),
      )
    ).filter(Boolean);

    if (source.publishCover === true) {
      albumCoverMap[source.slug] = {
        cover: publicImageReference(cover),
        featured: featured.map(publicImageReference),
      };
    } else if (source.publishCover === false) {
      delete albumCoverMap[source.slug];
    }

    manifests.push({
      objectKey: `manifests/albums/${source.slug}.json`,
      localPath: `tmp/album-manifests/${source.slug}.json`,
      upload: uploadManifest && shouldUpload,
    });
    const queuedVariantStart = variantUploadsByKey.size;

    if (shouldUpload) {
      const criticalObjectKeys = new Set([
        cover.objectKey,
        ...featured.map((image) => image.objectKey),
        ...entries.slice(0, 2).map((image) => image.objectKey),
      ]);

      for (const entry of entries) {
        uploadsByKey.set(entry.objectKey, {
          objectKey: entry.objectKey,
          localPath: entry.localPath,
          bytes: entry.bytes,
        });

        for (const width of generateVariants ? variantWidths : []) {
          // Generate derivatives into ignored tmp/ storage; they are uploaded to R2, not committed.
          // eslint-disable-next-line no-await-in-loop
          const variant = await buildVariant(entry, width);

          variantUploadsByKey.set(variant.objectKey, variant);
        }

        if (generateVariants && criticalObjectKeys.has(entry.objectKey)) {
          for (const width of modernVariantWidths) {
            // Critical covers are stored as AVIF so the first request does not pay encode latency.
            // eslint-disable-next-line no-await-in-loop
            const variant = await buildModernVariant(entry, width);

            variantUploadsByKey.set(variant.objectKey, variant);
          }
        }
      }
    }

    console.log(
      `${source.slug}: ${sourceType} manifest, ${manifestImages.length} images, ${
        shouldUpload ? variantUploadsByKey.size - queuedVariantStart : 0
      } variants queued${shouldUpload ? "" : ", uploads skipped"}`,
    );
  }

  await mkdir("config", { recursive: true });
  await mkdir("tmp", { recursive: true });
  await mkdir("tmp/album-manifests", { recursive: true });
  await writeFile("config/album-covers.ts", toCoverTs(albumCoverMap));
  formatCoverFile();

  for (const manifestFile of manifestFiles) {
    // eslint-disable-next-line no-await-in-loop
    await writeFile(manifestFile.localPath, `${JSON.stringify(manifestFile.manifest, null, 2)}\n`);
  }

  await writeFile(
    "tmp/album-upload-plan.json",
    `${JSON.stringify(
      {
        bucket,
        generatedAt: new Date().toISOString(),
        manifests: manifests
          .filter((manifest) => manifest.upload)
          .map(({ upload: _upload, ...manifest }) => manifest),
        objects: [...uploadsByKey.values()].toSorted((a, b) =>
          a.objectKey.localeCompare(b.objectKey),
        ),
        variants: [...variantUploadsByKey.values()].toSorted((a, b) =>
          a.objectKey.localeCompare(b.objectKey),
        ),
      },
      null,
      2,
    )}\n`,
  );
};

await main();
