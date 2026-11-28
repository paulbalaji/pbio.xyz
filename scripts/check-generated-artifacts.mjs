import { execFileSync, spawnSync } from "node:child_process";

const forbiddenTrackedPathPatterns = [
  /^\.astro\//,
  /^\.wrangler\//,
  /(^|\/)\.cloudflare\//,
  /^dist\//,
  /^tmp\//,
  /^config\/album-images\.ts$/,
  /^config\/album-images\//,
  /(^|\/)album-manifests\//,
  /(^|\/)album-variants\//,
  /(^|\/)slug\.json$/,
  /(^|\/)variants\/w\d+\//,
  /(^|\/)PASSWORDS\.md$/i,
  /(^|\/)(?:\.env|\.dev\.vars)(?![^/]*\.example$)[^/]*$/,
  /^config\/[^/]+\.local\.json$/,
];

const trackedFiles = execFileSync("git", ["ls-files", "-z"], {
  encoding: "utf8",
})
  .split("\0")
  .filter(Boolean);

const violations = trackedFiles.filter((file) =>
  forbiddenTrackedPathPatterns.some((pattern) => pattern.test(file)),
);

// The staged content is what a commit would publish. Report paths only, never matching values.
const verifiers = spawnSync(
  "git",
  [
    "grep",
    "--cached",
    "--files-with-matches",
    "-z",
    "-I",
    "-E",
    "--",
    "pbkdf2-sha256:[0-9]+:[A-Za-z0-9_-]+:[A-Za-z0-9_-]{43}([^A-Za-z0-9_-]|$)",
  ],
  { encoding: "utf8" },
);

if (verifiers.status !== 0 && verifiers.status !== 1) {
  throw new Error("Could not scan tracked files for album password verifiers.");
}

const verifierFiles = verifiers.stdout.split("\0").filter(Boolean);
if (violations.length || verifierFiles.length) {
  console.error("Generated artifacts or private credential files are tracked in git:");
  for (const violation of violations) console.error(`- ${violation}`);
  for (const file of verifierFiles) console.error(`- ${file} (album password verifier)`);
  process.exit(1);
}

console.log("No generated artifacts or private gallery credentials are tracked.");
