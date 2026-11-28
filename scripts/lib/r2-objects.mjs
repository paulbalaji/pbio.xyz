import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { AwsClient } from "aws4fetch";

const cfCli = fileURLToPath(new URL("../../node_modules/cf/bin/cf", import.meta.url));
const execFileAsync = promisify(execFile);
const defaultTimeoutMs = 180000;
const maxBuffer = 32 * 1024 * 1024;

class R2ObjectError extends Error {
  constructor(operation, key, detail) {
    super(`R2 ${operation} failed (${detail}) for ${key}`);
    this.name = "R2ObjectError";
  }
}

const encodePathSegment = (segment) =>
  encodeURIComponent(segment).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );

const hasControlCharacters = (value) => {
  for (const character of value) {
    const codePoint = character.codePointAt(0);
    if (codePoint <= 0x1f || codePoint === 0x7f) {
      return true;
    }
  }

  return false;
};

const validateObject = ({ bucket, key }) => {
  if (
    typeof bucket !== "string" ||
    bucket.length === 0 ||
    bucket === "." ||
    bucket === ".." ||
    hasControlCharacters(bucket)
  ) {
    throw new Error("R2 bucket name must be a non-empty string without control characters.");
  }

  if (typeof key !== "string" || key.length === 0 || hasControlCharacters(key)) {
    throw new Error("R2 object key must be a non-empty string without control characters.");
  }

  if (key.split("/").some((segment) => segment === "." || segment === "..")) {
    throw new Error("R2 object keys cannot contain dot segments.");
  }
};

const validateTimeout = (timeoutMs) => {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1) {
    throw new Error("R2 operation timeout must be a positive integer.");
  }
};

const readS3Credentials = (env) => {
  if (!Object.hasOwn(env, "R2_ACCESS_KEY_ID")) {
    return undefined;
  }

  const accessKeyId = env.R2_ACCESS_KEY_ID;
  const accountId = env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = env.CLOUDFLARE_API_TOKEN;

  if (typeof accessKeyId !== "string" || !/^[a-f\d]{32}$/i.test(accessKeyId)) {
    throw new Error("R2_ACCESS_KEY_ID must be a 32-character Cloudflare R2 token ID.");
  }

  if (typeof accountId !== "string" || !/^[a-f\d]{32}$/i.test(accountId)) {
    throw new Error("CLOUDFLARE_ACCOUNT_ID must be a 32-character hexadecimal account ID.");
  }

  if (typeof apiToken !== "string" || apiToken.length === 0) {
    throw new Error("CLOUDFLARE_API_TOKEN is required when R2_ACCESS_KEY_ID is set.");
  }

  return {
    accessKeyId,
    accountId,
    secretAccessKey: createHash("sha256").update(apiToken).digest("hex"),
  };
};

const createObjectUrl = ({ accountId, bucket, key }) => {
  const path = [bucket, ...key.split("/")].map(encodePathSegment).join("/");
  return `https://${accountId}.r2.cloudflarestorage.com/${path}`;
};

const runCfObjectCommand = async (
  { operation, bucket, key, localPath, contentType, timeoutMs },
  execFileImpl,
) => {
  const args = ["--no-warnings", cfCli, "r2", "objects", operation, key, "--bucket-name", bucket];

  if (operation === "put") {
    args.push("--file", localPath, "--content-type", contentType);
  }

  try {
    const { stdout } = await execFileImpl(process.execPath, args, {
      encoding: "buffer",
      maxBuffer,
      timeout: timeoutMs,
      windowsHide: true,
    });
    return operation === "get" ? Buffer.from(stdout) : undefined;
  } catch (error) {
    if (error instanceof R2ObjectError) {
      throw error;
    }

    const timedOut = error?.killed === true || error?.code === "ETIMEDOUT";
    const status = Number.isInteger(error?.code) ? `cf exit ${error.code}` : "cf error";
    throw new R2ObjectError(operation.toUpperCase(), key, timedOut ? "timed out" : status);
  }
};

export const createR2ObjectTransport = ({
  env = process.env,
  fetchImpl = globalThis.fetch,
  execFileImpl = execFileAsync,
} = {}) => {
  const getR2Object = async ({ bucket, key, timeoutMs = defaultTimeoutMs }) => {
    validateObject({ bucket, key });
    validateTimeout(timeoutMs);
    const credentials = readS3Credentials(env);

    if (!credentials) {
      return runCfObjectCommand({ operation: "get", bucket, key, timeoutMs }, execFileImpl);
    }

    const signal = AbortSignal.timeout(timeoutMs);
    const url = createObjectUrl({ ...credentials, bucket, key });

    try {
      const client = new AwsClient({
        accessKeyId: credentials.accessKeyId,
        region: "auto",
        secretAccessKey: credentials.secretAccessKey,
        service: "s3",
      });
      const request = await client.sign(url, {
        method: "GET",
        redirect: "error",
        signal,
      });
      const response = await fetchImpl(request);

      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        throw new R2ObjectError("GET", key, `HTTP ${response.status}`);
      }

      const bytes = Buffer.from(await response.arrayBuffer());

      if (signal.aborted) {
        throw new R2ObjectError("GET", key, "timed out");
      }

      return bytes;
    } catch (error) {
      if (error instanceof R2ObjectError) {
        throw error;
      }

      throw new R2ObjectError("GET", key, signal.aborted ? "timed out" : "request failed");
    }
  };

  const putR2Object = async ({
    bucket,
    key,
    localPath,
    body,
    contentType,
    cacheControl,
    timeoutMs = defaultTimeoutMs,
  }) => {
    validateObject({ bucket, key });
    validateTimeout(timeoutMs);

    if (typeof contentType !== "string" || contentType.length === 0) {
      throw new Error("R2 object content type must be a non-empty string.");
    }

    const credentials = readS3Credentials(env);

    if (!credentials) {
      if (typeof localPath !== "string" || localPath.length === 0) {
        throw new Error("A localPath is required for Cloudflare CLI R2 uploads.");
      }

      return runCfObjectCommand(
        { operation: "put", bucket, key, localPath, contentType, timeoutMs },
        execFileImpl,
      );
    }

    let bytes;

    if (body === undefined) {
      if (typeof localPath !== "string" || localPath.length === 0) {
        throw new Error("A localPath or binary body is required for R2 uploads.");
      }

      bytes = await readFile(localPath);
    } else if (body instanceof ArrayBuffer) {
      bytes = Buffer.from(new Uint8Array(body));
    } else if (ArrayBuffer.isView(body)) {
      bytes = Buffer.from(body.buffer, body.byteOffset, body.byteLength);
    } else {
      throw new Error("R2 object body must be binary data.");
    }
    const headers = new Headers({ "Content-Type": contentType });

    if (cacheControl !== undefined) {
      headers.set("Cache-Control", cacheControl);
    }

    const signal = AbortSignal.timeout(timeoutMs);
    const url = createObjectUrl({ ...credentials, bucket, key });

    try {
      const client = new AwsClient({
        accessKeyId: credentials.accessKeyId,
        region: "auto",
        secretAccessKey: credentials.secretAccessKey,
        service: "s3",
      });
      const request = await client.sign(url, {
        body: bytes,
        headers,
        method: "PUT",
        redirect: "error",
        signal,
      });
      const response = await fetchImpl(request);

      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        throw new R2ObjectError("PUT", key, `HTTP ${response.status}`);
      }

      if (signal.aborted) {
        throw new R2ObjectError("PUT", key, "timed out");
      }
    } catch (error) {
      if (error instanceof R2ObjectError) {
        throw error;
      }

      throw new R2ObjectError("PUT", key, signal.aborted ? "timed out" : "request failed");
    }
  };

  return { getR2Object, putR2Object };
};

const defaultTransport = createR2ObjectTransport();

export const getR2Object = (...args) => defaultTransport.getR2Object(...args);
export const putR2Object = (...args) => defaultTransport.putR2Object(...args);
