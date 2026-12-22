# Runbook

Operational notes for publishing and maintaining `pbio.xyz`.

## Absolute Photo Safety Rule

Preserve original photographs and Lightroom export folders. Cleanup may remove generated
files under `tmp/`, `.astro/`, or `dist/`.

R2 is the durable delivery store for uploaded originals and manifests. Local export folders are ingest
inputs. Treat them as user-owned source material, not disposable build output.

## Publish a selection from a protected gallery

Keep the original password album in its private binding. Set its `selectionSlug` to a distinct
public album slug with `isSelection: true`. Give the selection its own manifest and cover under
the public prefix. Copy only approved entries, changing the prefix in `objectKey` and `src` while
keeping each hashed filename. Never generate this manifest from the full export directory.

The image routes require the file in both manifests and reuse the source bytes. Reconcile the
source only. Verify both public and excluded images after deployment, including derivatives.

To withdraw photos, update the selection manifest and replace any affected covers. Purge the zone
with `pnpm images:cache:purge`, then redeploy the site Worker through Depot. The purge alone leaves
automatic Workers Caching intact. Verify anonymous requests for removed originals and derivatives
return 404 on both pbio.xyz and the site Worker URL. Previously downloaded copies remain accessible.

## Upload A New Album

1. Confirm the export directory and the cover and featured image filenames.

   ```sh
   find '<export-directory>' -maxdepth 1 -type f -iname '*.jpg' | wc -l
   test -f '<export-directory>/cover.jpg'
   ```

2. Add the album to the JSON array in `config/album-sources.local.json`. This ignored operator file
   holds paths and selection rules. Keep it owner-readable only (`chmod 600` on macOS).

   ```json
   [
     {
       "slug": "example-gallery",
       "title": "Example Gallery",
       "directory": "/path/to/photo-export",
       "publishCover": true,
       "coverOriginalName": "cover.jpg",
       "featuredOriginalNames": ["cover.jpg", "featured.jpg"]
     }
   ]
   ```

   `publishCover: true` writes cover and featured references into the tracked cover map. Use it
   only for publicly listed albums. Prefer original filenames for local exports and object keys
   for R2-only albums. Local ingest requires macOS `sips` and `mdls`.

3. Add a publicly listed album to `config/albums.ts`. Use the album slug as `imageSlug` and set the
   requested `visibility`. For a hidden album keep `publishCover` false and add the album and its
   optional preview to the `PRIVATE_ALBUMS` secret after its objects finish uploading. See the
   secret format and Worker targets in [DEVELOPMENT.md](DEVELOPMENT.md#password-albums).

4. Add or update collection/card wiring.

   Listed album access policy lives in `config/albums.ts`. Mirror public curation to R2
   site config with `pnpm site-config:publish`. If a new album slug was added to code, update
   `config/projects.ts`/`config/carousels.ts` as the static fallback, then deploy. If only an
   already-configured album's cover, carousel order, or collection membership changed, edit/build the
   R2 JSON and skip the site Worker deploy unless album access policy changed.

   For the Japan collection fallback, update `japanCollectionCover`, `date`, `sortDate`, and the
   `projectSlugs` list. Collections are public project pages; keep `/albums` out of primary IA.

5. Add the album to `config/carousels.ts` if it should appear in the homepage featured set.

6. Generate the manifest, public cover map, originals upload plan, and variants for that specific new
   album.

   ```sh
   nvm use
   pnpm albums:manifest:variants -- --upload-slug japan-day-6
   ```

   `--upload-slug` keeps uploads scoped to the new album. The command updates opted-in cover entries
   for configured sources and retains the other public entries. Variants live in ignored
   `tmp/album-variants/`.

7. Upload originals, variants, and the album manifest to the private Western Europe
   `photo-gallery-weur` R2 bucket.

   ```sh
   pnpm albums:upload
   ```

   Keep `tmp/album-upload-state.json` and its `.jsonl` journal together when resuming an
   interrupted upload. Each successful PUT appends a key to the journal. Rerunning the command
   folds completed records into the JSON snapshot and retries missing files. Manifests always
   upload again. Run only one uploader per working directory.
   Object scripts use the `cf` CLI by default, preserving Depot and local Cloudflare CLI
   authentication. Explicitly setting `R2_ACCESS_KEY_ID` selects the S3-compatible API for
   bucket-scoped tokens; also provide `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` through
   the environment. The access key ID is the token ID, and the S3 secret is derived in memory as
   the SHA-256 hex digest of the API token. Supply the account ID and scoped token ID through
   the operator’s credentials environment. Keep the API token out of files and logs. S3 errors do not fall back to the CLI. S3 uploads apply content type and cache-control
   metadata; the CLI fallback retains content type and byte-exact stdout reads, but its `put`
   command has no cache-control option. The bucket remains private.

8. For existing, already-allowed public albums only: build and upload the dynamic site config JSON.

   ```sh
   pnpm site-config:publish
   ```

   This writes ignored JSON under `tmp/site-config/` and uploads only:

   - `manifests/site/v1/album-previews.json`
   - `manifests/site/v1/carousels.json`
   - `manifests/site/v1/collections.json`

   It must not upload original photographs or generated variants.

   For a brand-new album slug or visibility change, skip this step until after the standalone image
   Worker deploy in step 11. The R2 site config can expose new carousel or collection cards before a
   site Worker deploy, so publishing it before `pbio-xyz-images` has the new allowlist can briefly show
   broken images to production visitors.

9. Run checks.

   ```sh
   pnpm format
   pnpm artifacts:check
   pnpm check
   pnpm lint
   pnpm build
   ```

10. Commit and push `main`.

```sh
git status --short
git add -- config/album-covers.ts config/albums.ts config/projects.ts config/carousels.ts
git commit -m "feat: publish japan day 6 gallery"
git push origin main
```

11. Wait for the Depot CI production job on the pushed/merged `main` commit.

    Depot CI deploys the image Worker first, purges image caches after policy changes, deploys the
    album reconciler, publishes changed committed R2 site configuration, then deploys the www
    redirect and site. A new album allowlist therefore exists before public curation references it.
    No local deployment commands are needed. Missing credentials or failed production Worker
    probes fail the job. Post-deploy CI probes use the actual production Worker URL;
    canonical HTTP checks may report a Bot Fight Mode challenge warning rather than public-domain
    verification. Keep Bot Fight Mode enabled and verify canonical behavior in a browser when
    challenged. See `DEVELOPMENT.md` for manual workflow dispatch and config-republish recovery.

12. Verify the deployed route and exact new cover derivative after CI succeeds.

    ```sh
    curl -I 'https://pbio.xyz/project/japan-day-6?collection=japan'
    curl -I 'https://pbio.xyz/r2/albums/japan-day-6/<cover-hash>.jpg?w=480&q=82'
    ```

    The exact new cover derivative must return `200` on production before the publish is done.
    Depot CI probes the production Worker URL. Verify the canonical domain separately when CI
    reports a challenge. A broken new project-card
    image usually means an outdated image allowlist or missing uploaded derivative; inspect the
    image Worker deployment step and exact object before redeploying through Depot CI.

    For an explicitly requested manual album rollout after local asset upload, retain this path:

    ```sh
    pnpm --dir workers/images exec cf deploy
    # If access or public preview policy changed, purge before exposing updated public surfaces:
    pnpm images:cache:purge
    pnpm --dir scheduled/reconcile-albums exec cf deploy
    pnpm site-config:publish
    # If public cover/featured preview keys changed, purge again after publishing their R2 map:
    pnpm images:cache:purge
    pnpm run deploy
    curl -I 'https://pbio.xyz/r2/albums/<slug>/<cover-hash>.jpg?w=480&q=82'
    ```

    The purge commands are needed only for the indicated policy/preview changes and require a token
    with Cache Purge permission. Run the exact derivative check plus site/album probes before calling
    the manual publish complete. Local ingest and explicit manual album rollout remain supported;
    Depot CI is preferred for routine cloud code/config updates. Do not run manual and Depot CI
    production deployments simultaneously: wait for the current rollout to finish and avoid a
    duplicate local rollout when the same commit is already being deployed by Depot CI.

13. Clean generated local upload artifacts only after the R2 upload and deploy verification succeed.

    ```sh
    pnpm albums:cleanup
    ```

    This removes repo-local generated artifacts such as `tmp/album-variants/`, `tmp/album-manifests/`,
    `.astro/`, and `dist/`. It must never remove original exports or any source photographs.

## Update Album Covers

1. Update the matching source in `config/album-sources.local.json`.

   Use `coverOriginalName` for local export-backed albums. Use `coverObjectKey` only when the local
   export is gone and the existing R2 object key is the best durable reference.

2. Keep featured images explicit.

   ```json
   {
     "coverOriginalName": "cover.jpg",
     "featuredOriginalNames": ["cover.jpg", "featured.jpg"]
   }
   ```

3. Rebuild covers and, if only metadata changed, upload just the manifest for that slug.

   ```sh
   pnpm albums:manifest -- --upload-slug japan-day-6
   pnpm albums:upload
   ```

4. If the cover image is new or derivatives are missing, regenerate variants too.

   ```sh
   pnpm albums:manifest:variants -- --upload-slug japan-day-6
   pnpm albums:upload
   ```

## Create Or Update Collections

Collections live in `config/projects.ts` with `type: "collection"`.

- Use project slugs, not raw image paths, in `groups[].projectSlugs`.
- Set the collection cover from `albumCovers[slug].cover`.
- Update `date` and `sortDate` so the portfolio ordering is intentional.
- Keep the public IA small: collection pages are project pages, not primary `/albums` navigation.
- For a Japan day addition, append the new day slug to the Japan collection and usually update
  `japanCollectionCover` to the newest day.

## Variant Generation And Reconciliation

The standard grid widths in `shared/images/variants.ts` are `480`, `900` and `1400`.
Critical cover, featured, and first-two eager gallery images have stored AVIF variants at the standard
grid widths.

For originals of 20,000,000 bytes or more, the local variant build also writes a full-screen
JPEG at `variants/w2200/<original-key>`. It matches the lightbox width, respects EXIF rotation and
never upscales. The image Worker serves it before attempting a Cloudflare Images transform,
which has a 20 MB input limit. If a full-screen `f=auto` transform fails without a stored
full-screen JPEG, the Worker falls back to the stored 1400 JPEG. The reconciler cannot transform oversized
originals, so generate their full-screen JPEGs locally.

For a publish that must look correct immediately, generate and upload variants locally with:

```sh
pnpm albums:manifest:variants -- --upload-slug <album-slug>
pnpm albums:upload
```

The scheduled `scheduled/reconcile-albums/` Worker is a backstop, not the fast publish path. It audits
manifests, originals, covers, and variants, then generates missing variants within its per-run budget.
The current budget is intentionally bounded, so a new 67-image album needs many variant jobs and may
take hours if left only to cron.

Password and unlisted share links advertise only the configured 900px JPEG cover through the
`preview=social` access mode. This is intentionally narrower than gallery access: the image Worker
must verify the cover object key plus the exact format and width, and all other password assets must
continue to fail closed without a session. Run `pnpm albums:probe` after changing this policy; its
social-preview probes also confirm that unlisted projects stay out of the public project index and
emit `noindex` directives.

The site Worker's `/r2/*` route first serves an existing `variants/w{width}/...` object. If missing, it proxies
to the standalone image Worker configured by `IMAGE_WORKER_ORIGIN`. That Worker must be deployed with
current album config or it can reject a newly published album before it can transform the image.

## Tracker: Add Or Update A Title

The `/tracker` page is built from committed, public-only data. There is no import pipeline: edit
the canonical files by hand and push.

- `config/tracker/entries.json` holds every tracked title. Add or edit an object there:
  - Every entry has an `id` (lowercase slug, `a-z0-9` words joined by single hyphens), a `kind`
    (`film`, `tv` or `game`) and a `title`, plus an optional `year` (1900 to 2100).
  - Films and games use `viewings`, each with a `status` (`completed`, `played` or
    `in-progress`) and optional `on`, `rating` and `completion`. Films are always `completed`; add
    another viewing for a rewatch. An `in-progress` viewing needs `on` and has no `rating`.
  - TV uses `seasons`, each with a `number`, a `status` (`completed`, `in-progress` or
    `rewatching`) and optional `label`, `rating` and `on`. `in-progress` and `rewatching` seasons
    need `on`; `in-progress` seasons have no `rating`. `special: true` (with a `label`) marks a
    one-off special: its card is headed "Special" and it is counted apart from seasons. Unlisted
    seasons come from the TVmaze snapshot and show as unwatched or upcoming.
  - Every record has one date, `on`: the finish date for `completed`, otherwise the latest
    activity (update it when you watch or play more). The latest `on` (or `lastActivityOn`) orders
    the grid; the "Last viewed/played" line uses the latest one that is not `in-progress`.
  - `in-progress` and `rewatching` records are shown as in progress exactly as authored; change
    the status when you finish or stop.
  - Optional entry-level `lastActivityOn` records the latest activity not carried by any record's
    `on` (for example when the records are undated).
  - Dates are `YYYY-MM-DD`. Ratings run from 1 to 10 in 0.5 steps. `sources` accepts only public
    title pages (Letterboxd `/film/`, TrueAchievements `/game/`, Apple TV). Never add profile,
    diary, gamertag or viewing-activity URLs, or episode-level detail.
  - `sources` is provenance for editing and is not rendered or shipped to the browser. Game
    `completion` types are shown publicly in the detail modal.
- `config/tracker/favourites.json` holds the ordered favourite ids and the fan's deck size. A
  favourite can be any tracked title, including one in progress.
- For a new show, add the TV entry first, then add its TVmaze seasons to
  `config/tracker/seasons.json` with `pnpm tracker:seasons:refresh -- --add <entryId>=<tvmazeShowId>`
  (append `:<season>` for a show that shares one TVmaze series, such as Power Rangers; the season
  must be 1 or higher). `--add` rejects ids that are not a valid slug or not a `tv` entry in
  `entries.json`, and fetches only the added show(s); every existing snapshot entry is kept as
  saved. A plain `pnpm tracker:seasons:refresh` refreshes every show with a `tvmaze` id; the
  weekly Tracker seasons workflow runs that and opens a PR. Builds only read the committed
  snapshot and never fetch.
- In `seasons.json`, only `tvmaze`, `season` and `overrides` are hand-authored; the refresh
  rewrites the rest. Use `overrides` (`premieredOn`, `endedOn`, `status`, `seasons`) for facts
  TVmaze gets wrong, such as Breaking Bad's finale or the original Grand Tour's end. `seasons`
  replaces TVmaze's season list (the Grand Tour lists each special as a one-episode season, named
  by its `label` in `entries.json`). They apply
  at build time, so no refresh is needed. Shows TVmaze lacks use `"tvmaze": null` plus a hand-written
  `source`, lifecycle and `seasons`, and the refresh keeps them untouched.
- A TV rating is the mean of its rated, finished seasons weighted by each season's `episodes`
  (TVmaze `episodeOrder`, stored by the refresh); if any rated season has no count, it is a plain mean.
- In-progress titles (including rewatches) always come first in the grid and filtered lists.
  Within each group, order by the latest date on any record, then title. Upcoming
  vs aired seasons are the only thing evaluated against the build date, so they move on the next
  deploy.
- Every entry needs a poster before `pnpm tracker:test` passes: the test requires a one-to-one
  match between entry ids and `config/tracker-posters.ts`. See [Tracker Posters](#tracker-posters).
- Run `pnpm tracker:test`. The build also validates the data and fails on duplicate ids or seasons,
  unknown keys, invalid kinds, statuses, dates or ratings, and unresolved favourites.
  `tracker:test` checks collection invariants plus fixed identity facts (Loki, Mandalorian S3,
  Friends S10, the Cybertron trilogy, Power Rangers seasons, Grand Tour years, seasons and specials);
  routine data edits should not need test changes.

## Tracker Posters

Tracker posters live in the private `photo-gallery-weur` bucket, not in git. Each poster is a
content-hashed `tracker/posters/<id>-<hash8>.webp` (max 720px wide) plus pre-generated
`variants/{webp,avif}/w{240,400,720}/...` renditions. `config/tracker-posters.ts` is the generated
`id -> { key, width, height }` map, and it is also the allowlist: both `/r2/*` handlers
(`workers/images/` on `pbio.xyz`, and the site Worker route on workers.dev) serve only map keys, only
at `?w=240|400|720` with `f=auto|webp|avif`, with `public, max-age=31536000, immutable`. Pages
render posters with `trackerPosterImage(id)` from `shared/tracker/posters.ts`.

To add or replace a poster:

```sh
cp ~/Downloads/poster.jpg tmp/tracker-posters-source/<tracker-id>.jpg
pnpm tracker:posters:upload -- --only <tracker-id>
```

The file stem must be the tracker entry id (`--source <dir>` overrides the folder). The script
only targets ids that exist in `config/tracker/entries.json`; source files for anything else are
ignored, and ids passed to `--only` must be valid, unique slugs that exist in `entries.json`. It
resizes and encodes with sharp, uploads each of the six objects to `photo-gallery-weur` (three
attempts, two-minute timeout each), and only then rewrites
`config/tracker-posters.ts`. There is no resume state: if an upload fails, fix the cause and rerun
the same command. Renders are cached under `tmp/tracker-posters/out/` and re-puts overwrite the same
content-hashed keys. Ids without a source file keep their existing entry, and ids whose source
already hashes to the mapped key are skipped. Entries that share artwork (for example two editions
of one game) each need their own `<id>.<ext>` copy to be re-rendered. Commit the map and push: CI
deploys `workers/images/`, and until then `pbio.xyz/r2/*` returns 404 for the new key. Use
`--dry-run` to preview. The source folder is only an ingest input, and the script never deletes it.

`--prune` works on its own and drops map entries for ids no longer in `entries.json`. It always
prunes against the full `entries.json` id set, never the `--only` subset, refuses to drop a poster
for an id that is still tracked, and prints the six leftover R2 keys for each dropped id.

Poster keys hash only `pipelineVersion` and the source bytes. The script pins a fingerprint of the
render settings (widths, formats, encoder and resize options) and fails with a "bump
pipelineVersion" error if they change. Bump `pipelineVersion` and pin the new fingerprint in
`scripts/upload-tracker-posters.mjs`; the next full upload then re-keys every poster.

### Taking A Poster Down

Dropping a key from the map stops serving it: the `/r2/*` handlers check the map before any cache
lookup, so once `workers/images/` and the site Worker deploy, the key returns 404. The six R2
objects stay in the bucket until you delete them.

1. Drop the key from the map. Every tracked entry needs a poster (`pnpm tracker:test` checks the
   map one-to-one), so either remove the tracker entry and run
   `pnpm tracker:posters:upload -- --prune`, or replace the poster with a new source image, which
   writes a new key and leaves the old one unreferenced. `--prune` prints the six leftover R2 keys
   for each dropped id.
2. Delete the six objects. With `KEY` set to the old map value
   (`tracker/posters/<id>-<hash8>.webp`):

   ```sh
   BUCKET=photo-gallery-weur
   KEY=tracker/posters/<id>-<hash8>.webp
   pnpm exec cf r2 objects delete "$KEY" --bucket-name "$BUCKET"
   for FORMAT in webp avif; do
     for WIDTH in 240 400 720; do
       # The w720 WebP is the base object itself, deleted above.
       [ "$FORMAT/$WIDTH" = "webp/720" ] && continue
       pnpm exec cf r2 objects delete "variants/$FORMAT/w$WIDTH/$KEY" --bucket-name "$BUCKET"
     done
   done
   ```

   Bucket-scoped credentials are S3-only; these manual `cf r2 objects delete` commands require
   the legacy admin CLI credential.

3. Run `pnpm tracker:test` and push. CI deploys `workers/images/` and, because the poster map
   changed, purges the zone's image cache.

Browsers and other clients that already fetched the poster keep their `immutable` copy for up to a
year; that cannot be revoked server-side.

## Local Cleanup

Use `pnpm albums:cleanup` after successful upload and verification. It deletes only generated repo
artifacts:

- `tmp/album-manifests/`
- `tmp/album-manifests-r2/`
- `tmp/album-upload-plan.json`
- `tmp/album-upload-state.json`, `tmp/album-upload-state.json.tmp`, `tmp/album-upload-state.jsonl`
- `tmp/album-variants/`
- `.astro/`
- `dist/`

Preserve original image exports, Lightroom folders, camera originals, and the operator’s ingest
configuration.

## Useful Debug Commands

```sh
pnpm albums:manifest:remote
ALBUM_PROBE_ORIGIN=https://pbio.xyz pnpm albums:probe
SITE_VERIFY_ORIGIN=https://pbio.xyz pnpm site:verify
pnpm exec cf workers deployments list --worker pbio-xyz-images
pnpm exec cf workers deployments list --worker pbio-reconcile-albums
curl -I 'https://pbio.xyz/r2/albums/<slug>/<hash>.jpg?w=480&q=82'
```

If the public derivative returns 404 for a newly added public album, check the Depot deploy of
`workers/images`. If scheduled reconciliation does not mention the new album, deploy
`scheduled/reconcile-albums`.
