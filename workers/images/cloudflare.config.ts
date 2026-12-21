import { bindings, defineConfig, triggers } from "cf/config";

export default defineConfig({
  worker: {
    name: "pbio-xyz-images",
    compatibilityDate: "2026-08-20",
    entrypoint: "index.ts",
    workersDev: true,
    previewUrls: false,
    // Access checks must run before the guarded derivative Cache API lookup.
    cache: {
      enabled: false,
    },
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
        pattern: "pbio.xyz/r2/*",
        zone: "pbio.xyz",
      }),
    ],
    env: {
      ALBUM_AUTH_SECRET: bindings.secret(),
      ALBUM_PASSWORD_HASHES: bindings.secret(),
      ALBUM_PASSWORD_HASHES_2: bindings.secret(),
      PRIVATE_ALBUMS: bindings.secret(),
      PRIVATE_ALBUMS_2: bindings.secret(),
      PRIVATE_ALBUMS_3: bindings.secret(),
      PHOTO_BUCKET: bindings.r2({
        name: "photo-gallery-weur",
      }),
      IMAGES: bindings.images({}),
    },
  },
});
