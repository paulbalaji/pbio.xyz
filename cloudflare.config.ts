import { bindings, defineConfig, triggers } from "cf/config";

// Only an explicit prod mode owns the public route; local/default builds target preview.
export default defineConfig(({ mode }) => ({
  worker: {
    name: mode === "prod" ? "pbio-xyz-site" : "pbio-xyz-site-preview",
    compatibilityDate: "2026-08-20",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "@astrojs/cloudflare/entrypoints/server",
    workersDev: true,
    previewUrls: false,
    cache: { enabled: true, crossVersionCache: false },
    assets: { htmlHandling: "drop-trailing-slash" },
    observability: {
      enabled: true,
      logs: { headSamplingRate: 0.05 },
      traces: { enabled: true, headSamplingRate: 0.01 },
    },
    triggers: mode === "prod" ? [triggers.fetch({ pattern: "pbio.xyz/*", zone: "pbio.xyz" })] : [],
    env: {
      IMAGE_WORKER_ORIGIN: bindings.text("https://pbio-xyz-images.pbio.workers.dev"),
      PHOTO_BUCKET: bindings.r2({ name: "photo-gallery-weur" }),
      IMAGE_SERVICE: bindings.worker({ worker: "pbio-xyz-images" }),
      WEB_VITALS: bindings.analyticsEngineDataset({ name: "pbio_web_vitals" }),
      ASSETS: bindings.assets(),
      ALBUM_AUTH_SECRET: bindings.secret(),
      ALBUM_PASSWORD_HASHES: bindings.secret(),
      ALBUM_PASSWORD_HASHES_2: bindings.secret(),
      PRIVATE_ALBUMS: bindings.secret(),
      PRIVATE_ALBUMS_2: bindings.secret(),
      PRIVATE_ALBUMS_3: bindings.secret(),
      // Workers Rate Limiting only supports 10s or 60s periods.
      ALBUM_AUTH_RATE_LIMIT: bindings.rateLimit({
        namespace: mode === "prod" ? "1001" : "1002",
        simple: { limit: 5, period: 60 },
      }),
    },
  },
}));
