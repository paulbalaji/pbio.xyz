import { realpathSync } from "node:fs";
import { readFile, stat, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { putR2Object } from "./lib/r2-objects.mjs";

const planPath = "tmp/album-upload-plan.json";
const statePath = "tmp/album-upload-state.json";
const failuresPath = "tmp/album-upload-failures.json";
const concurrency = Number(process.env.ALBUM_UPLOAD_CONCURRENCY ?? 4);
const continueOnError = process.env.ALBUM_UPLOAD_CONTINUE_ON_ERROR === "1";
const putRetries = Number(process.env.ALBUM_UPLOAD_RETRIES ?? 3);
const putTimeoutMs = Number(process.env.ALBUM_UPLOAD_TIMEOUT_MS ?? 180000);

if (!Number.isInteger(concurrency) || concurrency < 1) {
  throw new Error("ALBUM_UPLOAD_CONCURRENCY must be a positive integer.");
}

if (!Number.isInteger(putRetries) || putRetries < 1) {
  throw new Error("ALBUM_UPLOAD_RETRIES must be a positive integer.");
}

if (!Number.isInteger(putTimeoutMs) || putTimeoutMs < 1000) {
  throw new Error("ALBUM_UPLOAD_TIMEOUT_MS must be an integer of at least 1000.");
}

const readJson = async (path, fallback) => {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    if (error?.code === "ENOENT") {
      return fallback;
    }

    throw error;
  }
};

export const putObjectOnce = ({ bucket, objectKey, localPath, contentType, cacheControl }) =>
  putR2Object({
    bucket,
    key: objectKey,
    localPath,
    contentType,
    cacheControl,
    timeoutMs: putTimeoutMs,
  });

export const putObject = async (object, putOnce = putObjectOnce) => {
  let lastError;

  for (let attempt = 1; attempt <= putRetries; attempt += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop
      return await putOnce(object);
    } catch (error) {
      lastError = error;

      if (attempt === putRetries) {
        break;
      }

      console.warn(
        `retrying ${object.objectKey} after failed upload attempt ${attempt}/${putRetries}: ${error.message.split("\n")[0]}`,
      );
    }
  }

  throw lastError;
};

const assertUploadableObject = async ({ label, localPath, objectKey }) => {
  if (typeof localPath !== "string" || localPath.length === 0) {
    throw new Error(`${label}: ${objectKey} is missing a localPath in the upload plan.`);
  }

  try {
    const fileStat = await stat(localPath);

    if (!fileStat.isFile()) {
      throw new Error(`${label}: ${objectKey} localPath is not a file: ${localPath}`);
    }
  } catch (error) {
    if (error?.code === "ENOENT") {
      throw new Error(`${label}: ${objectKey} local file is missing: ${localPath}`, {
        cause: error,
      });
    }

    throw error;
  }
};

const main = async () => {
  const plan = await readJson(planPath);
  const state = await readJson(statePath, { uploaded: [] });
  const uploaded = new Set(state.uploaded);
  const failures = [];

  const persistState = async () => {
    await writeFile(
      statePath,
      `${JSON.stringify({ uploaded: [...uploaded].toSorted(), updatedAt: new Date().toISOString() }, null, 2)}\n`,
    );
  };

  const uploadPhase = async ({ force = false, label, objects }) => {
    const pending = force ? objects : objects.filter((object) => !uploaded.has(object.objectKey));
    let completed = 0;
    let nextIndex = 0;

    console.log(
      `${label}: uploading ${pending.length} objects to ${plan.bucket}; ${uploaded.size} already uploaded.`,
    );

    if (pending.length === 0) {
      return;
    }

    const worker = async () => {
      while (nextIndex < pending.length) {
        const object = pending[nextIndex];
        nextIndex += 1;

        // Each worker is sequential; concurrency is controlled by the worker pool above.
        // eslint-disable-next-line no-await-in-loop
        await assertUploadableObject({ label, ...object });
        // eslint-disable-next-line no-await-in-loop
        try {
          // eslint-disable-next-line no-await-in-loop
          await putObject({ bucket: plan.bucket, ...object });
          uploaded.add(object.objectKey);
          completed += 1;
          // Persist every object so interrupted uploads never lose a large completed put.
          // eslint-disable-next-line no-await-in-loop
          await persistState();
        } catch (error) {
          if (!continueOnError) {
            throw error;
          }

          failures.push({
            error: error.message,
            label,
            localPath: object.localPath,
            objectKey: object.objectKey,
          });
          console.warn(
            `${label}: deferred failed upload ${object.objectKey}: ${error.message.split("\n")[0]}`,
          );
        }

        if (completed % 10 === 0 || completed === pending.length) {
          console.log(`${label}: ${completed}/${pending.length} uploaded`);
        }
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(concurrency, pending.length) }, () => worker()),
    );
  };

  await uploadPhase({
    label: "originals",
    objects: plan.objects.map((object) =>
      Object.assign(object, {
        cacheControl: "public, max-age=31536000, immutable",
        contentType: "image/jpeg",
      }),
    ),
  });
  await uploadPhase({
    label: "variants",
    objects: (plan.variants ?? []).map((object) =>
      Object.assign(object, {
        cacheControl: "public, max-age=31536000, immutable",
        contentType: object.contentType ?? "image/jpeg",
      }),
    ),
  });
  await uploadPhase({
    force: true,
    label: "manifests",
    objects: plan.manifests.map((object) =>
      Object.assign(object, {
        cacheControl: "private, max-age=60",
        contentType: "application/json",
      }),
    ),
  });
  await persistState();

  if (failures.length > 0) {
    await writeFile(
      failuresPath,
      `${JSON.stringify({ failures, updatedAt: new Date().toISOString() }, null, 2)}\n`,
    );
    throw new Error(
      `Deferred ${failures.length} failed upload${failures.length === 1 ? "" : "s"}.`,
    );
  }
};

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
