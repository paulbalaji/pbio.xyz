import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { createR2ObjectTransport } from "./lib/r2-objects.mjs";
import { putObject as putAlbumObject } from "./upload-album-objects.mjs";
import { putObject as putTrackerPoster } from "./upload-tracker-posters.mjs";

const execFileAsync = promisify(execFile);
const accountId = "ec007ac9c0f7ebf3954e61e69fafe7b2";
const accessKeyId = "d6538bc213a46e9e007a65c2fdac2715";
const apiToken = "offline-r2-transport-test-token";
const s3Env = {
  CLOUDFLARE_ACCOUNT_ID: accountId,
  CLOUDFLARE_API_TOKEN: apiToken,
  R2_ACCESS_KEY_ID: accessKeyId,
};

const rfc3986 = (value) =>
  encodeURIComponent(value).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );

const hmac = (key, value) => createHmac("sha256", key).update(value).digest();

const expectedAuthorization = (request, secretAccessKey) => {
  const authorization = request.headers.get("authorization");
  const signedHeaders = authorization.match(/SignedHeaders=([^, ]+)/)[1];
  const date = request.headers.get("x-amz-date");
  const url = new URL(request.url);
  const canonicalPath = rfc3986(decodeURIComponent(url.pathname.replace(/\+/g, " "))).replace(
    /%2F/g,
    "/",
  );
  const canonicalHeaders = `${signedHeaders
    .split(";")
    .map((name) => {
      const value = name === "host" ? url.host : request.headers.get(name);
      return `${name}:${value.replace(/\s+/g, " ")}`;
    })
    .join("\n")}\n`;
  const canonicalRequest = [
    request.method,
    canonicalPath,
    "",
    canonicalHeaders,
    signedHeaders,
    request.headers.get("x-amz-content-sha256"),
  ].join("\n");
  const credentialScope = `${date.slice(0, 8)}/auto/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    date,
    credentialScope,
    createHash("sha256").update(canonicalRequest).digest("hex"),
  ].join("\n");
  const dateKey = hmac(`AWS4${secretAccessKey}`, date.slice(0, 8));
  const regionKey = hmac(dateKey, "auto");
  const serviceKey = hmac(regionKey, "s3");
  const signingKey = hmac(serviceKey, "aws4_request");
  const signature = hmac(signingKey, stringToSign).toString("hex");

  return `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
};

const hideWarnings = async (operation) => {
  const originalWarn = console.warn;
  console.warn = () => {};

  try {
    return await operation();
  } finally {
    console.warn = originalWarn;
  }
};

test("signed S3 PUT preserves binary bytes, metadata, and escaped key segments", async () => {
  const body = Buffer.from([0, 255, 13, 10, 1, 128]);
  let request;
  let receivedBody;
  const transport = createR2ObjectTransport({
    env: s3Env,
    fetchImpl: async (signedRequest) => {
      request = signedRequest;
      receivedBody = Buffer.from(await signedRequest.arrayBuffer());
      return new Response(null, { status: 200 });
    },
  });

  await transport.putR2Object({
    bucket: "photo-gallery-weur",
    key: "odd names/雪 #1?.jpg",
    body,
    cacheControl: "public, max-age=31536000, immutable",
    contentType: "image/jpeg",
  });

  assert.deepEqual(receivedBody, body);
  assert.equal(
    request.url,
    `https://${accountId}.r2.cloudflarestorage.com/photo-gallery-weur/odd%20names/%E9%9B%AA%20%231%3F.jpg`,
  );
  assert.equal(new URL(request.url).search, "");
  assert.equal(request.redirect, "error");
  assert.equal(request.headers.get("content-type"), "image/jpeg");
  assert.equal(request.headers.get("cache-control"), "public, max-age=31536000, immutable");
  const secretAccessKey = createHash("sha256").update(apiToken).digest("hex");
  assert.equal(
    request.headers.get("authorization"),
    expectedAuthorization(request, secretAccessKey),
  );
});

test("S3 GET returns the response bytes without decoding", async () => {
  const body = Buffer.from([0, 255, 123, 34, 125]);
  let request;
  const transport = createR2ObjectTransport({
    env: s3Env,
    fetchImpl: async (signedRequest) => {
      request = signedRequest;
      return new Response(body);
    },
  });

  const result = await transport.getR2Object({
    bucket: "photo-gallery-weur",
    key: "manifests/雪 #?.json",
  });

  assert.deepEqual(result, body);
  assert.equal(
    request.url,
    `https://${accountId}.r2.cloudflarestorage.com/photo-gallery-weur/manifests/%E9%9B%AA%20%23%3F.json`,
  );
  assert.equal(request.redirect, "error");
});

test("S3 configuration is required as a complete set and never falls back", async () => {
  let networkCalls = 0;
  let cliCalls = 0;
  const operation = {
    bucket: "photo-gallery-weur",
    key: "albums/test/image.jpg",
    contentType: "image/jpeg",
    body: Buffer.from([1]),
  };

  const transports = [
    { R2_ACCESS_KEY_ID: accessKeyId },
    { R2_ACCESS_KEY_ID: accessKeyId, CLOUDFLARE_ACCOUNT_ID: accountId },
  ].map((env) =>
    createR2ObjectTransport({
      env,
      fetchImpl: async () => {
        networkCalls += 1;
        return new Response(null, { status: 200 });
      },
      execFileImpl: async () => {
        cliCalls += 1;
        return { stdout: Buffer.alloc(0) };
      },
    }),
  );

  await Promise.all(
    transports.map((transport) => assert.rejects(transport.putR2Object(operation), /CLOUDFLARE_/)),
  );

  const rejectedTransport = createR2ObjectTransport({
    env: s3Env,
    fetchImpl: async () => {
      networkCalls += 1;
      return new Response("private response body", { status: 403 });
    },
    execFileImpl: async () => {
      cliCalls += 1;
      return { stdout: Buffer.alloc(0) };
    },
  });

  await assert.rejects(
    rejectedTransport.putR2Object(operation),
    (error) =>
      error.message.includes("HTTP 403") &&
      error.message.includes(operation.key) &&
      !error.message.includes(apiToken) &&
      !error.message.includes("private response body"),
  );
  assert.equal(networkCalls, 1);
  assert.equal(cliCalls, 0);
});

test("S3 GET timeout remains active while consuming a slow response body", async () => {
  const transport = createR2ObjectTransport({
    env: s3Env,
    fetchImpl: async (request) => {
      return new Response(
        new ReadableStream({
          start(controller) {
            const timer = setTimeout(() => controller.enqueue(new Uint8Array([1])), 200);
            const abort = () => {
              clearTimeout(timer);
              controller.error(new Error("private response body"));
            };

            if (request.signal.aborted) {
              abort();
            } else {
              request.signal.addEventListener("abort", abort, { once: true });
            }
          },
        }),
      );
    },
  });

  await assert.rejects(
    transport.getR2Object({
      bucket: "photo-gallery-weur",
      key: "manifests/slow.json",
      timeoutMs: 20,
    }),
    (error) =>
      error.message.includes("timed out") &&
      error.message.includes("manifests/slow.json") &&
      !error.message.includes("private response body"),
  );
});

test("unsafe dot-segment keys are rejected before transport", async () => {
  let networkCalls = 0;
  const transport = createR2ObjectTransport({
    env: s3Env,
    fetchImpl: async () => {
      networkCalls += 1;
      return new Response(null, { status: 200 });
    },
  });

  await assert.rejects(
    transport.getR2Object({ bucket: "photo-gallery-weur", key: "albums/../secret" }),
    /dot segments/,
  );
  assert.equal(networkCalls, 0);
});

test("Cloudflare CLI fallback preserves raw GET bytes, arguments, content type, and timeout", async () => {
  const manifestBytes = Buffer.from([0, 123, 34, 125, 255]);
  const calls = [];
  const transport = createR2ObjectTransport({
    env: {},
    execFileImpl: async (...args) => {
      calls.push(args);
      return { stdout: calls.length === 1 ? manifestBytes : Buffer.alloc(0) };
    },
  });
  const getResult = await transport.getR2Object({
    bucket: "photo-gallery-weur",
    key: "albums/test/manifest.json",
    timeoutMs: 9000,
  });

  await transport.putR2Object({
    bucket: "photo-gallery-weur",
    key: "albums/test/image.jpg",
    localPath: "/source/image.jpg",
    contentType: "image/jpeg",
    cacheControl: "public, max-age=31536000, immutable",
    timeoutMs: 7000,
  });

  assert.deepEqual(getResult, manifestBytes);
  assert.deepEqual(calls[0][1].slice(2, 6), ["r2", "objects", "get", "albums/test/manifest.json"]);
  assert.equal(calls[0][2].timeout, 9000);
  assert.equal(calls[0][2].encoding, "buffer");
  assert.deepEqual(calls[1][1].slice(2, 6), ["r2", "objects", "put", "albums/test/image.jpg"]);
  assert.ok(calls[1][1].includes("--file"));
  assert.ok(calls[1][1].includes("/source/image.jpg"));
  assert.ok(calls[1][1].includes("--content-type"));
  assert.ok(calls[1][1].includes("image/jpeg"));
  assert.ok(!calls[1][1].includes("--cache-control"));
  assert.equal(calls[1][2].timeout, 7000);

  const failedTransport = createR2ObjectTransport({
    env: {},
    execFileImpl: async () => {
      const error = new Error(`private CLI response ${apiToken}`);
      error.code = 1;
      error.stdout = `private stdout ${apiToken}`;
      error.stderr = `private stderr ${apiToken}`;
      throw error;
    },
  });

  await assert.rejects(
    failedTransport.getR2Object({
      bucket: "photo-gallery-weur",
      key: "albums/test/private.json",
    }),
    (error) =>
      error.message.includes("cf exit 1") &&
      error.message.includes("albums/test/private.json") &&
      !error.message.includes(apiToken) &&
      !error.message.includes("private stdout") &&
      !error.message.includes("private stderr"),
  );
});

test("album and tracker poster callers retain their retry counts", async () => {
  await hideWarnings(async () => {
    let albumAttempts = 0;
    await putAlbumObject({ objectKey: "albums/test/image.jpg" }, async () => {
      albumAttempts += 1;
      if (albumAttempts < 3) throw new Error("temporary failure");
    });
    assert.equal(albumAttempts, 3);

    let posterAttempts = 0;
    await putTrackerPoster({ key: "tracker/posters/test.webp" }, async () => {
      posterAttempts += 1;
      if (posterAttempts < 3) throw new Error("temporary failure");
    });
    assert.equal(posterAttempts, 3);
  });
});

test("tracker poster --prune writes the map with zero uploads", async () => {
  const fixtureDir = await mkdtemp(join(tmpdir(), "pbio-tracker-posters-"));

  try {
    const entriesPath = fileURLToPath(new URL("../config/tracker/entries.json", import.meta.url));
    const originalMapPath = fileURLToPath(new URL("../config/tracker-posters.ts", import.meta.url));
    const fixtureEntriesDir = join(fixtureDir, "config", "tracker");
    const fixtureMapPath = join(fixtureDir, "config", "tracker-posters.ts");
    const scriptPath = fileURLToPath(new URL("./upload-tracker-posters.mjs", import.meta.url));

    await mkdir(fixtureEntriesDir, { recursive: true });
    await copyFile(entriesPath, join(fixtureEntriesDir, "entries.json"));
    await copyFile(originalMapPath, fixtureMapPath);

    const { stdout, stderr } = await execFileAsync(process.execPath, [scriptPath, "--prune"], {
      cwd: fixtureDir,
      encoding: "utf8",
      env: { ...process.env, R2_ACCESS_KEY_ID: "" },
      timeout: 120000,
    });

    assert.match(`${stdout}${stderr}`, /0 objects to upload/);
    assert.match(`${stdout}${stderr}`, /Wrote config\/tracker-posters\.ts/);

    const originalMap = await import(`${pathToFileURL(originalMapPath).href}?t=${Date.now()}`);
    const writtenMap = await import(`${pathToFileURL(fixtureMapPath).href}?t=${Date.now()}`);
    assert.deepEqual(writtenMap.trackerPosters, originalMap.trackerPosters);
  } finally {
    await rm(fixtureDir, { force: true, recursive: true });
  }
});
