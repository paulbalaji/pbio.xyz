import { defineConfig, triggers } from "cf/config";

export default defineConfig({
  worker: {
    name: "pbio-xyz-www-redirect",
    compatibilityDate: "2026-08-20",
    entrypoint: "index.ts",
    workersDev: false,
    previewUrls: false,
    observability: {
      enabled: true,
      logs: {
        headSamplingRate: 0.05,
      },
      traces: {
        enabled: true,
        headSamplingRate: 0.01,
      },
    },
    triggers: [
      triggers.fetch({
        pattern: "www.pbio.xyz/*",
        zone: "pbio.xyz",
      }),
    ],
  },
});
