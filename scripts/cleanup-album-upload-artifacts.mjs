import { rm } from "node:fs/promises";

const generatedPaths = [
  "tmp/album-manifests",
  "tmp/album-manifests-r2",
  "tmp/album-upload-plan.json",
  "tmp/album-upload-state.json",
  "tmp/album-upload-state.json.tmp",
  "tmp/album-upload-state.jsonl",
  "tmp/album-variants",
  "tmp/site-config",
  ".astro",
  "dist",
];

for (const path of generatedPaths) {
  // Keep this script scoped to repo-local generated artifacts. It must never
  // remove source export folders or any original photographs outside the repo.
  // eslint-disable-next-line no-await-in-loop
  await rm(path, { force: true, recursive: true });
  console.log(`removed ${path}`);
}

console.log("album cleanup complete; original photo exports were not touched");
