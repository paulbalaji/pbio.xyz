import { bindings, defineConfig, triggers } from "cf/config";

export default defineConfig({
  worker: {
    name: "pbio-reconcile-albums",
    compatibilityDate: "2026-08-20",
    entrypoint: "index.ts",
    workersDev: true,
    previewUrls: false,
    observability: {
      enabled: true,
      logs: {
        headSamplingRate: 1,
      },
      traces: {
        enabled: true,
        headSamplingRate: 0.01,
      },
    },
    triggers: [
      triggers.scheduled({
        schedule: "2,17,32,47 * * * *",
      }),
    ],
    env: {
      AUDIT_CONCURRENCY: bindings.text("24"),
      MAX_IMAGES_PER_RUN: bindings.text("180"),
      SOURCE_SCAN_LIMIT: bindings.text("1000"),
      VARIANT_GENERATION_LIMIT: bindings.text("5"),
      PHOTO_BUCKET: bindings.r2({
        name: "photo-gallery-weur",
      }),
      IMAGE_SERVICE: bindings.worker({
        worker: "pbio-xyz-images",
      }),
      IMAGES: bindings.images({}),
      PRIVATE_ALBUMS: bindings.secret(),
      PRIVATE_ALBUMS_2: bindings.secret(),
      PRIVATE_ALBUMS_3: bindings.secret(),
    },
  },
});
