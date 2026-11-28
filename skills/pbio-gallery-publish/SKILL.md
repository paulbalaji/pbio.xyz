---
name: pbio-gallery-publish
description: Publish pbio.xyz photo gallery exports end to end. Use when the user asks to upload, publish, add, update, or verify a pbio.xyz album/gallery/photo export, especially Japan day exports, album covers, portfolio collection wiring, R2 manifests, Cloudflare Workers, standalone image Worker, scheduled reconciler, or broken project-card/gallery images.
---

# pbio Gallery Publish

Use this skill for this repository album publishing and cover updates. The job is not done
when files are uploaded or site Worker deploys; the production route and the exact new cover derivative
must work after standalone Workers are current.

## Required Reads

Read these repo docs before edits:

- `AGENTS.md`
- `RUNBOOK.md`
- `DEVELOPMENT.md`
- `PRODUCT.md` and `DESIGN.md` if product, IA, copy, or visual curation changes

## Publish Workflow

1. Confirm repo state and source export.

   ```sh
   git status --short --branch
   find '<export-folder>' -maxdepth 1 -type f \( -iname '*.jpg' -o -iname '*.jpeg' \) | wc -l
   ```

2. Wire the album in the standard places.

   - Source ingest: `config/album-sources.local.json`
   - Access policy: `config/albums.ts` for listed albums, `PRIVATE_ALBUMS` for hidden albums
   - Portfolio collection fallback: `config/projects.ts`
   - Homepage carousel fallback: `config/carousels.ts`
   - Generated cover map for listed albums: `config/album-covers.ts`

   Prefer `coverOriginalName` and `featuredOriginalNames` for local export-backed albums. If the
   user names a cover, use it. Set `publishCover: true` only for listed albums. Keep the source file
   private and outside Git.

3. Generate the manifest and variants for the new slug.

   ```sh
   nvm use
   pnpm albums:manifest:variants -- --upload-slug <slug>
   ```

4. Upload originals, variants, and manifest to R2.

   ```sh
   pnpm albums:upload
   ```

   Object scripts use the `cf` CLI by default, including in Depot. For bucket-scoped local
   credentials, set `R2_ACCESS_KEY_ID` to the non-secret R2 token ID and provide
   `CLOUDFLARE_ACCOUNT_ID` plus `CLOUDFLARE_API_TOKEN` through the environment. The S3 secret is
   derived in memory from the API token. Never
   write the token to a file or log. Setting the ID explicitly selects S3 with no fallback after
   errors. Depot keeps using its existing CLI path.

   Do not run `pnpm site-config:publish` yet for a brand-new album slug or visibility change. The R2
   site config can expose new carousel or collection cards before a site Worker deploy, so publish it only
   after `pbio-xyz-images` has the new allowlist.

5. Run checks.

   ```sh
   pnpm format
   pnpm artifacts:check
   pnpm check
   pnpm lint
   pnpm build
   ```

   Run `pnpm check` and `pnpm build` sequentially. `pnpm build` invokes `pnpm check`, and running
   them in parallel can race on Astro's `.astro/content-assets.mjs.tmp` file and produce a false
   filesystem failure.

6. Commit/push or merge to `main`, then wait for the Depot CI production rollout.

   ```sh
   git add -- config/album-covers.ts config/albums.ts config/projects.ts config/carousels.ts
   git commit -m "feat: publish <album title> gallery"
   git push origin main
   ```

   CI deploys `workers/images/` first, purges caches after access-policy changes, deploys
   `scheduled/reconcile-albums/`, publishes changed R2 curation, then deploys the www redirect and
   site and runs probes/cache warming against the actual production Worker's `workers.dev` URL.
   Public alias checks report explicit Bot Fight Mode challenges as unverified in Depot CI; keep
   Bot Fight Mode enabled. Manual local deployment still verifies canonical production strictly.
   Source export uploads must finish before the code merge;
   Depot CI uses existing R2 objects and never requires local photo folders. See `DEVELOPMENT.md`
   for manual dispatch/retry recovery.

   Local ingest and explicitly requested manual album rollout remain supported after uploading
   originals/manifests/variants:

   ```sh
   pnpm --dir workers/images exec cf deploy
   # Purge here if album access or public preview policy changed.
   pnpm images:cache:purge
   pnpm --dir scheduled/reconcile-albums exec cf deploy
   pnpm site-config:publish
   # Purge again here if public cover/featured preview keys changed.
   pnpm images:cache:purge
   pnpm run deploy
   ```

   Bucket-scoped credentials are S3-only; manual `cf r2 objects delete` commands require the legacy
   admin CLI credential.

   Run purge commands only for the indicated changes, using a token with zone Cache Purge
   permission. Keep Depot CI preferred for routine cloud code/config updates. Never run manual
   and Depot CI production deployments simultaneously or duplicate an active Depot CI rollout;
   wait for the existing rollout first. The exact cover derivative and production probes below
   are required for either deployment path.

7. Verify the production route and exact new derivative after the chosen rollout succeeds.

   ```sh
   curl -I 'https://pbio.xyz/project/<slug>?collection=<collection>'
   curl -I 'https://pbio.xyz/r2/albums/<slug>/<cover-hash>.jpg?w=480&q=82'
   ALBUM_PROBE_ORIGIN=https://pbio.xyz pnpm albums:probe
   SITE_VERIFY_ORIGIN=https://pbio.xyz pnpm site:verify
   ```

   If `site:verify` hangs, stop it and report that it hung; keep the targeted route/image checks
   and `albums:probe` as the deployment proof.

8. Cleanup only generated repo artifacts after upload and verification.

   ```sh
   pnpm albums:cleanup
   ```

   Preserve source photo exports and the operator’s ingest configuration.
