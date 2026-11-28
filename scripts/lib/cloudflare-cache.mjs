import { execFileSync } from "node:child_process";

export const purgeCache = (body) => {
  execFileSync(
    "pnpm",
    [
      "exec",
      "cf",
      "cache",
      "purge",
      "--zone",
      process.env.CLOUDFLARE_ZONE_ID || "pbio.xyz",
      "--force",
      "--body",
      JSON.stringify(body),
    ],
    { stdio: ["ignore", "ignore", "inherit"], timeout: 30_000 },
  );
};
