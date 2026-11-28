import { stat } from "node:fs/promises";
import { join } from "node:path";
import { purgeCache } from "./lib/cloudflare-cache.mjs";
import { putR2Object } from "./lib/r2-objects.mjs";

const bucket = process.env.SITE_CONFIG_BUCKET ?? "photo-gallery-weur";
const outputDir = join("tmp", "site-config");
const putTimeoutMs = Number(process.env.SITE_CONFIG_UPLOAD_TIMEOUT_MS ?? 180000);
const apiToken = process.env.CLOUDFLARE_API_TOKEN;

if (!Number.isInteger(putTimeoutMs) || putTimeoutMs < 1000) {
  throw new Error("SITE_CONFIG_UPLOAD_TIMEOUT_MS must be an integer of at least 1000.");
}

const objects = [
  {
    localPath: join(outputDir, "album-previews.json"),
    objectKey: "manifests/site/v1/album-previews.json",
  },
  {
    localPath: join(outputDir, "carousels.json"),
    objectKey: "manifests/site/v1/carousels.json",
  },
  {
    localPath: join(outputDir, "collections.json"),
    objectKey: "manifests/site/v1/collections.json",
  },
];

const purgeSiteHtmlCache = () => {
  if (!apiToken) {
    console.log(
      "Skipped the site-config cache-tag purge because CLOUDFLARE_API_TOKEN is not set; cached HTML expires within five minutes.",
    );
    return;
  }

  purgeCache({ tags: ["site-config"] });
  console.log("Purged cached site-config HTML by tag.");
};

const putObject = ({ localPath, objectKey }) =>
  putR2Object({
    bucket,
    key: objectKey,
    localPath,
    contentType: "application/json",
    timeoutMs: putTimeoutMs,
  });

const assertFile = async ({ localPath, objectKey }) => {
  try {
    const fileStat = await stat(localPath);

    if (!fileStat.isFile()) {
      throw new Error(`${objectKey}: ${localPath} is not a file.`);
    }
  } catch (error) {
    if (error?.code === "ENOENT") {
      throw new Error(`${objectKey}: missing ${localPath}; run pnpm site-config:build first.`, {
        cause: error,
      });
    }

    throw error;
  }
};

const main = async () => {
  for (const object of objects) {
    // Keep these uploads sequential and obvious; they are tiny editorial JSON files.
    // eslint-disable-next-line no-await-in-loop
    await assertFile(object);
    // eslint-disable-next-line no-await-in-loop
    await putObject(object);
    console.log(`Uploaded ${object.objectKey}`);
  }

  purgeSiteHtmlCache();
};

await main();
