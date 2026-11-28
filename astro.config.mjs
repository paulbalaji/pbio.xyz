import { defineConfig } from "astro/config";
import cloudflare from "@astrojs/cloudflare";
import { cacheCloudflare } from "@astrojs/cloudflare/cache";

export default defineConfig({
  site: "https://pbio.xyz",
  devToolbar: {
    enabled: false,
  },
  output: "server",
  adapter: cloudflare({
    imageService: "compile",
  }),
  cache: {
    provider: cacheCloudflare(),
  },
  routeRules: {
    "/": { maxAge: 60, swr: 240, tags: ["site-config"] },
    "/projects": { maxAge: 60, swr: 240, tags: ["site-config"] },
    "/api/projects": { maxAge: 60, swr: 240, tags: ["site-config"] },
    "/api/collections": { maxAge: 60, swr: 240, tags: ["site-config"] },
  },
  vite: { environments: { ssr: { build: { sourcemap: true } } } },
  session: false,
});
