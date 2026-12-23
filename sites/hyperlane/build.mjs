import { cpSync, rmSync, copyFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
rmSync("dist", { recursive: true, force: true });
cpSync("public", "dist", { recursive: true });
copyFileSync("data/activity.json", "dist/activity.json");
