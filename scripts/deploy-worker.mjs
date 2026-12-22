#!/usr/bin/env node

import { probeFetch, previewCookie } from "./lib/probe-fetch.mjs";
import { spawn } from "node:child_process";
import { access, readdir, readFile } from "node:fs/promises";
import { resolve as resolvePath } from "node:path";

const args = new Set(process.argv.slice(2));
const hasFlag = (name) => args.has(name);
const preview = hasFlag("--preview");
const skipBuild = hasFlag("--skip-build");
const skipVerify = hasFlag("--skip-verify");
const browserVerify = hasFlag("--browser-verify");
const mode = preview ? "preview" : "prod";
const workerName = preview ? "pbio-xyz-site-preview" : "pbio-xyz-site";
const publicOrigin = preview ? `https://${workerName}.pbio.workers.dev` : "https://pbio.xyz";
const workerOrigin = `https://${workerName}.pbio.workers.dev`;
const verifyUrl = new URL(process.env.SITE_DEPLOY_VERIFY_ORIGIN ?? publicOrigin);

if (
  ![publicOrigin, workerOrigin].includes(verifyUrl.origin) ||
  verifyUrl.pathname !== "/" ||
  verifyUrl.search ||
  verifyUrl.hash ||
  verifyUrl.username ||
  verifyUrl.password
) {
  throw new Error(
    `Verification origin must target ${workerName}: ${publicOrigin} or ${workerOrigin}.`,
  );
}

const origin = verifyUrl.origin;
if (preview && !skipVerify) previewCookie(origin);
const baseEnv = {};
const probeEnv = {};
const accessEnv = {};
const deployEnv = {};
for (const [name, value] of Object.entries(process.env)) {
  if (["CF_ACCESS_CLIENT_ID", "CF_ACCESS_CLIENT_SECRET", "PBIO_PREVIEW_JWT"].includes(name))
    accessEnv[name] = value;
  else if (name.startsWith("ALBUM_PROBE_")) probeEnv[name] = value;
  else if (name === "CLOUDFLARE_API_TOKEN" || name === "CLOUDFLARE_ACCOUNT_ID")
    deployEnv[name] = value;
  else baseEnv[name] = value;
}

const run = (command, commandArgs, options = {}) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, commandArgs, {
      env: { ...baseEnv, ...options.env },
      cwd: options.cwd,
      stdio: "inherit",
    });

    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`${command} ${commandArgs.join(" ")} exited ${code}`));
    });
  });

const gitSha = await new Promise((resolve, reject) => {
  let output = "";
  const child = spawn("git", ["rev-parse", "--short", "HEAD"], { env: baseEnv });

  child.stdout.on("data", (chunk) => {
    output += chunk;
  });
  child.on("error", reject);
  child.on("close", (code) =>
    code === 0 ? resolve(output.trim()) : reject(new Error(`git rev-parse exited ${code}`)),
  );
});

console.log(`Deploying ${gitSha} to ${workerName}${preview ? " (preview)" : " (production)"}.`);

if (!skipBuild) {
  await run("pnpm", ["check"]);
  await run("pnpm", ["exec", "astro", "build", "--mode", mode]);
}

const outputDirectory = ".cloudflare/output/v1";
const buildContext = JSON.parse(
  await readFile(`${outputDirectory}/config.json`, "utf8"),
).buildContext;
const builtConfig = JSON.parse(
  await readFile(`${outputDirectory}/workers/default/worker.config.json`, "utf8"),
);
const builtRoutes = builtConfig.triggers ?? [];

if (buildContext?.mode !== mode || buildContext.isPreview !== false) {
  throw new Error(`Build output must be a regular ${mode} build.`);
}

if (builtConfig.name !== workerName) {
  throw new Error(
    `Built Worker target ${String(builtConfig.name)} does not match requested target ${workerName}.`,
  );
}

if (builtConfig.cache?.enabled !== true || builtConfig.cache?.crossVersionCache !== false) {
  throw new Error("Site deployments require an enabled, version-isolated Worker cache.");
}

const builtAssetDirectory = resolvePath(outputDirectory, "workers/default/assets");

if (
  !preview &&
  !builtRoutes.some((route) => route?.pattern === "pbio.xyz/*" && route?.zone === "pbio.xyz")
) {
  throw new Error("Production build is missing the pbio.xyz/* route.");
}

if (preview && builtRoutes.length > 0) {
  throw new Error("Preview builds must not own public routes.");
}
if (builtConfig.previewUrls !== false) {
  throw new Error("Version preview URLs must remain disabled.");
}

const deployArgs = ["exec", "cf", "deploy", "--prebuilt", "--mode", mode];
deployArgs.push("--message", `git:${gitSha}`);

if (!preview) {
  await run("pnpm", ["exec", "cf", "deploy", "--message", `git:${gitSha}`], {
    cwd: "workers/www-redirect",
    env: deployEnv,
  });
}

await run("pnpm", deployArgs, { env: deployEnv });

// `cf deploy` returns before every edge serves the new version, and smoke checks against the
// old one fail. Wait until each prerendered page is served byte-for-byte from this build and its
// assets exist here, several times in a row because edges can briefly disagree.
const prerenderedPages = async (directory, prefix = "/") => {
  const pages = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolvePath(directory, entry.name);
    if (entry.isDirectory() && entry.name !== "_astro")
      // eslint-disable-next-line no-await-in-loop
      pages.push(...(await prerenderedPages(path, `${prefix}${entry.name}/`)));
    // Static assets drop trailing slashes. Credentialed probes never follow redirects.
    else if (entry.name === "index.html")
      pages.push({ path: prefix.slice(0, -1) || "/", file: path });
  }
  return pages;
};

const servesThisBuild = async () => {
  const pages = await prerenderedPages(builtAssetDirectory);
  const results = await Promise.all(
    [{ path: "/" }, ...pages].map(async ({ path, file }) => {
      const html = await probeFetch(new URL(path, origin), { signal: AbortSignal.timeout(15_000) })
        .then((response) => (response.ok ? response.text() : undefined))
        .catch(() => undefined);
      if (html === undefined) return `${path} unavailable`;
      if (file && html !== (await readFile(file, "utf8"))) return `${path} differs`;
      const assets = [...html.matchAll(/["'](\/_astro\/[^"'?#]+)/g)].map((match) => match[1]);
      const missing = await Promise.all(
        [...new Set(assets)].map((asset) =>
          access(resolvePath(builtAssetDirectory, `.${asset}`)).then(
            () => undefined,
            () => `${path} references ${asset}`,
          ),
        ),
      );
      return missing.find(Boolean);
    }),
  );
  return results.filter(Boolean);
};

const waitForCurrentBuild = async () => {
  const deadline = Date.now() + 180_000;
  let streak = 0;
  while (streak < 3) {
    // eslint-disable-next-line no-await-in-loop
    const outdated = await servesThisBuild();
    streak = outdated.length === 0 ? streak + 1 : 0;
    if (outdated.length && Date.now() > deadline)
      throw new Error(`${origin} still serves another build after 180s: ${outdated.join("; ")}`);
    if (outdated.length)
      console.log(`Waiting for ${origin} to serve this build: ${outdated.join("; ")}.`);
    // eslint-disable-next-line no-await-in-loop
    if (streak < 3) await new Promise((resolve) => setTimeout(resolve, 3000));
  }
};

if (!skipVerify) {
  console.log(`Waiting for ${workerName} at ${origin}.`);
  await waitForCurrentBuild();
}

// Depot runs these as separate steps so only the album probe receives its fixtures.
if (!skipVerify && !hasFlag("--defer-probes")) {
  await run("pnpm", ["retry", "3", "5000", "pnpm", "site:smoke"], {
    env: {
      ...accessEnv,
      SITE_SMOKE_ORIGIN: origin,
    },
  });
  await run("pnpm", ["retry", "3", "5000", "pnpm", "albums:probe"], {
    env: {
      ...accessEnv,
      ...probeEnv,
      ALBUM_PROBE_ORIGIN: origin,
    },
  });

  if (browserVerify) {
    await run("pnpm", ["site:verify"], {
      env: {
        ...accessEnv,
        SITE_VERIFY_ORIGIN: origin,
      },
    });
  }
}

console.log(`Deployed: ${publicOrigin}. Verification origin: ${origin}`);
