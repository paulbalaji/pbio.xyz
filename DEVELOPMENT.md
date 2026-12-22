# Development, Debugging, And Deployment

This is the operational runbook for `pbio.xyz`. Keep it current when commands, Cloudflare resources,
or deployment flow change.

## Setup

Use pnpm only.

```sh
nvm use
pnpm install --frozen-lockfile
```

The pinned tools are Node 26.15.1 and pnpm 12.29.0.
`pnpm check` runs TypeScript 7 on the project and checks Astro components with
`tools/astro-check`. That workspace needs the TypeScript 6 compiler API until
`@astrojs/check` supports TypeScript 7. Keep both checks enabled.
Cloudflare operations use the pinned `cf` CLI.
The stack uses Astro 7.5, Cloudflare adapter v15, and Cloudflare Vite plugin v2;
Wrangler is no longer installed. Worker packages share the root pnpm workspace and lockfile.

`cloudflare.config.ts` owns runtime bindings, routes, cache policy, and schedules. Standalone Workers
also have a `vite.config.ts` for bundling and source maps. Astro manages its own assets directory.
Build output and generated runtime types live under ignored `.cloudflare/` directories.

Local sign-in uses `pnpm exec cf auth login`; `cf` has its own credentials and does not reuse
Wrangler login. CI continues to use `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
Run commands from the repository root so `cf` can read the project config, or use `pnpm --dir` for
a standalone Worker. `cf` does not accept Wrangler's `--config` or `--env` flags.

Only `--mode prod` selects the production site and apex route. Default builds (Vite's `production`
mode), local development, and `--mode preview` select the route-less preview Worker. Deployment
scripts build and deploy with the same explicit mode and validate the build output before upload.
Astro dev/build commands run directly because the current `cf` framework detector rejects apps at a
pnpm workspace root. Astro's adapter emits the same `.cloudflare/output/v1/` Build Output, deployed
with `cf deploy --prebuilt --mode <mode>`. Standalone Worker packages use `cf build`/`cf deploy`.
`pnpm build` keeps the type check before `astro build`.

## Daily Development

```sh
pnpm dev
```

Open the local URL printed by Astro. Astro 7 uses the Cloudflare Vite plugin and `workerd` for local
development. Use `pnpm deploy:preview` when a deployed binding or edge-cache check is more useful.

## Shipping Posture

`pbio.xyz` should optimize for fast production iteration. The default operating loop is:

```txt
edit -> scoped checks -> push/merge main -> Depot CI deploy -> inspect production -> fix forward
```

This is a personal site, not a high-change-control enterprise app. If a visual or product tweak is
low risk, ship it to production quickly and correct it with another small commit/deploy if needed.
Use staging only when it is genuinely useful: risky auth/DNS/runtime work, an isolated design fork,
or a case where comparing a preview URL will be faster than fixing production forward.

Do not over-invest in local reproduction for Cloudflare/R2/image-runtime issues when the production
deploy loop is faster and the blast radius is acceptable. Local checks should catch syntax, type,
lint, and build failures; production is the source of truth for final visual/runtime behavior.

Depot CI deploys production after every push or PR merge to `main`. A cloud coding session
can complete code/config edits, PR review/merge, rollout, and production checks without access to a
local computer. Watch the CI deployment result before reporting that a change is shipped. Manual
workflow dispatch on `main` redeploys the current commit; see Depot CI/CD below.

Local `pnpm run deploy` is available for exceptional recovery or explicit local deployment requests.
For local visual iteration, `pnpm dev` remains the fastest preview and does not publish anything.

Before committing:

```sh
pnpm format
pnpm artifacts:check
pnpm check
pnpm lint
pnpm build
```

Use Conventional Commits for every commit and PR title.

## Tracker Data

The `/tracker` build reads only committed data: the public tracker entries and the TVmaze season
snapshot in `config/tracker/seasons.json` (validated by `config/tracker/seasons.ts`). `pnpm dev` and `pnpm build` never call TVmaze or any other
network source. Posters are served from R2 through the image Worker, not from `public/`.

The season snapshot is refreshed manually or by the weekly `.depot/workflows/tracker-seasons.yml`
workflow, which opens or updates a `chore(tracker): refresh TVmaze season snapshot` PR only when the
snapshot changed:

```sh
pnpm tracker:seasons:refresh
pnpm tracker:seasons:refresh -- --add <entryId>=<tvmazeShowId>[:<seasonNumber>]
```

Tracker labels are computed at build time from authored data; only upcoming-vs-aired seasons
depend on the build date, so they move on the next deploy. There is deliberately no scheduled
redeploy.

The snapshot is plain JSON keyed by tracker entry id. The refresh reads show identities from each
entry's hand-authored `tvmaze` id and optional `season`; its only tracker-data read is `--add`
checking that the id is a `tv` entry in `config/tracker/entries.json`. `--add` fetches only the
added show(s) and keeps every existing entry as saved. Failed shows always keep their saved entry,
warnings are printed, and the run stops after a few consecutive network failures. It writes
sorted `JSON.stringify` output, which oxfmt accepts as-is, and only when the content changed. The
refresh preserves `tvmaze`, `season` and `overrides`. `overrides` apply when the snapshot loads.
Entries with `"tvmaze": null` (Amazon-sourced revivals) are hand-curated and kept verbatim. The
data is TVmaze CC BY-SA; keep the credit in the `seasons.ts` header and the page footnote.

Failures are classified and written to `$GITHUB_OUTPUT` as `network_failures`, `data_failures` and
`bailed`. Network failures are DNS/connect/timeout errors, exhausted 429/5xx retries and unreadable
JSON; data failures are other HTTP errors (such as a 404 for a deleted show), provider identity
mismatches and unusable season catalogues. The workflow:

- fails with `::error::` on any data failure, so one permanently broken show cannot silently block
  every future refresh PR;
- on network failures or a bail-out only, warns and exits green without touching a pending PR;
- when nothing changed, closes any open refresh PR;
- otherwise runs `pnpm tracker:test && pnpm check` and only then pushes the branch and opens or
  updates the PR. `tracker:test` pins some season identities and dates, so a genuine TVmaze change
  can fail this step; update the test with the snapshot in that case.

Checkout runs with `persist-credentials: false`; only the push step sets an authenticated remote,
and the actions are pinned to commit SHAs. Depot supplies a repository GitHub App token with
`contents: write` and `pull-requests: write` for the refresh workflow. Unlike GitHub Actions'
automatic token, its pushes and PRs can trigger Depot CI validation.

`/tracker` is quiet: `noindex` in its robots meta and an `X-Robots-Tag: noindex` header from
`public/_headers`; `BaseLayout` omits canonical and social preview tags on `noindex` pages unless a
page opts back into previews with `socialPreview`. Production smoke checks assert this, scan the
tracker HTML and scripts for structural private-evidence markers, enforce a page-specific JS budget
(`SITE_SMOKE_TRACKER_JS_BUDGET`, default 80 KB), and fetch the first R2 poster.
`SITE_SMOKE_TRACKER=skip` exists only for smoking an older deployment without `/tracker`.

## Album Ingest

Create the ignored `config/album-sources.local.json` using the example in `RUNBOOK.md`. It contains
operator-only source paths and cover selections. Local ingest uses the macOS `sips` and `mdls` tools.
Keep this file and generated manifests and variants out of git.

```sh
pnpm albums:manifest:variants -- --upload-slug <album-slug>
pnpm albums:upload
pnpm site-config:publish
pnpm albums:cleanup
```

`pnpm albums:manifest` is hybrid by default:

- albums with an available local export folder are rebuilt from disk, sorted by capture timestamp,
  and queued for original/manifest upload
- albums without a local export folder are read from their existing R2 manifest and are not queued
  for re-upload

Every run creates ignored local output under `tmp/`. A source must set `publishCover: true` to
write its cover and featured references to `config/album-covers.ts`. Use this only for publicly
listed albums. Hidden albums use the `PRIVATE_ALBUMS` Worker binding. R2 object scripts use the `cf` CLI by default, preserving Depot and local
Cloudflare CLI authentication. Explicitly setting `R2_ACCESS_KEY_ID` selects the S3-compatible API
for bucket-scoped tokens; also provide `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in the
environment. The access key ID is the token ID, and the S3 secret is derived in memory as the
SHA-256 hex digest of the API token. Supply the account and key IDs for the scoped token:

```sh
export R2_ACCESS_KEY_ID='<r2-access-key-id>'
export CLOUDFLARE_ACCOUNT_ID='<account-id>'
# Inject CLOUDFLARE_API_TOKEN through the external secret environment.
```

Never save or print the API token. S3 errors do not fall back to the CLI. S3 uploads apply the
caller's content type and cache-control metadata; the CLI fallback retains content type and
byte-exact stdout reads, but its `put` command has no cache-control option. The bucket remains
private, with no public R2 domain.

`pnpm albums:upload` uploads the queued originals, variants, and R2
manifests to the private Western Europe `photo-gallery-weur` bucket. For new album publishes, use
`--upload-slug <album-slug>` so only the new album's originals, manifest, and variants are queued
while the full cover map still rebuilds. Local variant generation is part of the publish workflow
when the album must render correctly immediately.

Use the strict local path when intentionally rebuilding every manifest from export folders:

```sh
pnpm albums:manifest:local
pnpm albums:upload
```

Use the remote-only path when you only need to refresh cover references from already-published
manifests. It uses the same source configuration and needs R2 access:

```sh
pnpm albums:manifest:remote
```

The normal ingest path for a new temporary export is:

```sh
pnpm albums:manifest:variants -- --upload-slug <album-slug>
pnpm albums:upload
```

`pnpm site-config:publish` rebuilds the dynamic public curation JSON from the current TypeScript
fallback config and uploads only `manifests/site/v1/*.json` to R2. It does not upload or duplicate
photographs. Once an album slug and access policy already exist in code, future cover, carousel, and
collection edits can be made by updating that R2 JSON and verifying production without a site
Worker deploy.

Astro's Cloudflare cache provider serves eligible public HTML from Workers Cache before invoking the
site Worker. Entries are fresh for one minute and may be served stale while revalidating for another
four minutes. The homepage and project index deliberately render lock indicators independently of
album cookies so their cached HTML is safe for every visitor. Public gallery and non-collection
project pages are also cacheable; query-string variants, authorization requests, collections, and
protected or unlisted galleries are not.

Cloudflare's cache is demand-filled rather than globally push-replicated. `pnpm run deploy` therefore
finishes by warming every public HTML route plus the homepage, project-index, font, avatar, cover,
and hashed assets at the calling edge. Run the larger bounded pass after a substantial gallery
publish or cache purge to request every responsive derivative referenced by every public gallery:

```sh
SITE_WARM_ORIGIN=https://pbio.xyz pnpm site:cache:warm -- --all-images
```

Use `--plan` first to count the public pages and derivatives without fetching the assets. The warmer
never visits collection, protected, or unlisted pages and never requests untransformed R2 originals.
It improves the populated edge and upper-tier path, but it cannot force every object into every
Cloudflare lower-tier data center; first-contact latency in a new region still depends on the small,
cache-safe Worker/R2 cold path.

Site deployments require `cache.crossVersionCache: false` in the generated Cloudflare build output,
so each Worker version starts with an isolated HTML cache. During activation, successive requests can
briefly reach different versions. Deployment warming checks every public page's hashed asset references
against the uploaded build using `SITE_WARM_ASSET_DIRECTORY`, waits up to 30 seconds per page for the
ordinary cached URL to become coherent. It does not bypass HTML caching or accept missing assets:
persistent stale references and asset HTTP failures still fail the rollout. Standalone warming without
that variable retains its usual behavior.

When `CLOUDFLARE_API_TOKEN` is available, `pnpm site-config:publish` purges Cache API documents with the
`site-config` tag after all R2 documents upload. This zone purge does not invalidate automatic Workers
Caching HTML; that still expires within its one-minute plus four-minute SWR window or resets on a new
site Worker deployment. The token needs Cache Purge permission for the `pbio.xyz` zone. Without
that token, the command reports that it skipped invalidation and the one-minute plus four-minute SWR
window bounds staleness.

For a brand-new album slug or album visibility change, deploy `workers/images/` before running
`pnpm site-config:publish` or deploying the site Worker. The dynamic site config can expose new carousel or
collection cards immediately, and the site Worker can render the new fallback config immediately, but the image
route will reject the slug until `pbio-xyz-images` has the updated allowlist.

After the Workers, site config, site deploy, and production probes have succeeded, run
`pnpm albums:cleanup` to remove generated repo-local artifacts.

Missing derivatives can be served by the image Worker fallback at request time and then backfilled by
`scheduled/reconcile-albums/` in bounded batches, but this is a backstop rather than the preferred
publish path. Generate and upload variants during album publish so covers, project cards, grids, and
lightboxes work on first render.

Do not hand-write large album image arrays into source files.

Never delete original photographs or local export folders as part of cleanup. `pnpm albums:cleanup`
is intentionally scoped to generated repo artifacts such as `tmp/album-variants/`,
`tmp/album-manifests/`, `.astro/`, and `dist/`.

See `RUNBOOK.md` for the full album upload, cover update, collection update, Worker deploy, and
verification flow.

## Debugging

Use the smallest check that proves or disproves the issue:

```sh
pnpm check
pnpm lint
pnpm build
```

For deployed route/layout smoke tests, install Chromium with `pnpm exec playwright install chromium`
first:

```sh
SITE_VERIFY_ORIGIN=https://pbio-xyz-site-preview.pbio.workers.dev pnpm site:verify
```

For deployed album security/image-delivery probes:

```sh
ALBUM_PROBE_ORIGIN=https://pbio-xyz-site-preview.pbio.workers.dev pnpm albums:probe
```

To save screenshots while verifying:

```sh
SITE_VERIFY_ORIGIN=https://pbio-xyz-site-preview.pbio.workers.dev SITE_VERIFY_SCREENSHOTS=1 pnpm site:verify
```

Screenshots are written under `tmp/site-verify/` and should not be committed.

## Password Albums

Password-protected albums need:

- `ALBUM_PASSWORD_HASHES`, a JSON object mapping password album slugs to
  `pbkdf2-sha256:<iterations>:<salt>:<hash>` verifier strings on the site, preview, and image Workers.
- The same `ALBUM_AUTH_SECRET` on the site, preview, and image Workers.

Set `PRIVATE_ALBUMS` on the site, preview, image, and reconciliation Workers for hidden albums.
It holds a JSON object with `albums` (an array of `AlbumConfig` records with `listed: false` and
`visibility` set to `unlisted` or `password`) and `previews` (a map of private album slugs to
`{ cover, featured }` records, which can be empty). Each image reference uses `src`, `objectKey`,
`alt`, `width`, and `height` as in the public cover map. Store password verifiers separately.

Each Worker secret is limited to 5 KB. Split private albums across `PRIVATE_ALBUMS`,
`PRIVATE_ALBUMS_2` and `PRIVATE_ALBUMS_3` on the same four Workers. Each part uses the same JSON
format and must keep each album with its previews. Split verifiers across `ALBUM_PASSWORD_HASHES`
and `ALBUM_PASSWORD_HASHES_2` on the site, preview and image Workers. Use each slug once per
set. Duplicate slugs invalidate the set. Update only the part that owns the changed record.
For unused parts, set `{"albums":[],"previews":{}}` for albums and `{}` for verifiers. An empty
string invalidates the set.

Deploys preserve existing Worker secrets. Configure secrets on new Worker targets before publishing
protected albums. Keep plaintext passwords, verifiers, and hidden album records out of Git.
Protected assets fail closed and use `private, no-store` cache headers.

`POST /api/projects/<slug>/auth` is rate limited by the `ALBUM_AUTH_RATE_LIMIT` Workers Rate
Limiting binding, keyed by album slug and `CF-Connecting-IP`: 5 attempts per 60 seconds (the binding
only supports 10s or 60s periods), then `429` with `Retry-After: 60`. Counters are per Cloudflare
location and eventually consistent. Prod and preview use separate namespaces (`1001`/`1002`). A
missing or failing limiter fails closed with `429`.

Password and unlisted project pages use one deliberate public exception for link previews: the
configured cover may be requested as a 900px JPEG with `preview=social`. The shared access layer
validates the exact cover object key, format, and width before returning a public immutable response;
the marker must never authorize originals, featured photographs, other widths, or other album
objects. Password gallery assets still require a valid session, while ordinary unlisted assets keep
their link-only `private, no-store` behavior. Unlisted pages emit both HTML and HTTP `noindex`
directives and remain excluded from project indexes.

Cloudflare Workers Web Crypto rejects PBKDF2 iteration counts above `100000`. Keep hashes at
`pbkdf2-sha256:100000:...` so verification succeeds at runtime. The verifier also rejects counts
below `10000` to avoid trivial hashes.

Generate a password hash locally:

```sh
pnpm albums:password
```

Add the printed hash under the album slug in the private `ALBUM_PASSWORD_HASHES` JSON. Preserve the
other entries when uploading the replacement. Share the plaintext password only out-of-band.
Keep recoverable plaintext in the owner's password manager. For the existing gallery passwords,
search macOS Keychain Access for `pbio.xyz gallery passwords` and show its password field to see the
project-to-password map.

Set or rotate `ALBUM_AUTH_SECRET` and `ALBUM_PASSWORD_HASHES` on both site Workers and the image
Worker. For example, these commands prompt for the shared session secret:

```sh
pnpm exec cf workers secrets update ALBUM_AUTH_SECRET --worker pbio-xyz-site
pnpm exec cf workers secrets update ALBUM_AUTH_SECRET --worker pbio-xyz-site-preview
pnpm exec cf workers secrets update ALBUM_AUTH_SECRET --worker pbio-xyz-images
```

## Deploy Site Worker

For exceptional local recovery, build, deploy, and verify the current checkout (production on
`main`; use the explicit preview command for branch work):

```sh
pnpm run deploy
```

On `main`, this builds with `astro build --mode prod`, deploys the prebuilt production target as
`pbio-xyz-site`, runs bounded site and album probes against `https://pbio.xyz`, then warms all public
HTML and the critical render assets.

Useful options:

```sh
pnpm deploy:preview
pnpm run deploy -- --skip-verify
pnpm run deploy -- --browser-verify
```

`pnpm deploy:preview` publishes the route-less `pbio-xyz-site-preview` Worker. Maintainers run it
manually for trusted code because the preview uses production R2 and image services.
Every Worker config sets `preview_urls = false`: without it, each uploaded version keeps its own
public `<version>-<worker>.workers.dev` URL indefinitely, including superseded code. Deploys wait
until the verify origin serves this build's prerendered pages before smoke checks run. Use
`pnpm deploy:quick` only when verification will happen immediately afterward.

For a new album slug, deploy the standalone Workers before `pnpm run deploy` or `pnpm site-config:publish`
so production visitors never see frontend references to images that the image Worker still rejects.

## Deploy Workers

Use each Worker package from its folder. Read its `cloudflare.config.ts` before deploying.

Typical examples:

```sh
pnpm --dir workers/images exec cf deploy
pnpm --dir workers/www-redirect exec cf deploy
pnpm --dir scheduled/reconcile-albums exec cf deploy
```

The redirect-only Worker owns `www.pbio.xyz/*`. Keeping canonical redirects in a dedicated,
uncached entrypoint isolates them from the route-cached site Worker and makes its behavior explicit.

The image Worker disables automatic Workers Caching because it runs before the handler and could
return an old public derivative without checking current album access. Public and private derivative
bodies use a named Cache API store after manifest, visibility, and session checks on every request.
Dynamic cover/featured authorization reads R2 preview metadata directly rather than the five-minute
site-rendering metadata cache, so revoked preview keys cannot reuse cached access decisions.
The preview allowlist still unions committed static keys and R2 keys; revoking a committed static
preview requires a config change and image Worker deployment, while R2-only keys revoke immediately.

Zone purges clear the guarded Cache API derivatives and site-config documents; they do not clear
automatic Workers Caching. Depot CI retains the zone purge after access policy changes and again after
R2 preview publication to clear legacy cache entries and stale metadata:

```sh
CLOUDFLARE_API_TOKEN=<cache-purge-token> pnpm images:cache:purge
```

The token needs Cache Purge permission for the `pbio.xyz` zone. This purge is intentionally explicit
because it clears the full zone cache; ordinary code-only deploys do not need it.

Password-protected derivatives keep `private, no-store` browser/CDN headers and still authorize every
request. After authorization, the shared derivative Cache API store avoids rereading or transforming
the derivative body at the same Cloudflare edge. Public fallback JPEGs expire from this store after
60 seconds, allowing subsequent requests to retry modern formats. Album manifests use a
60-second edge cache and dynamic site-config documents use a five-minute, `site-config`-tagged edge
cache; both retain validation and R2 fallback behavior. A private-cache hit is exposed only for
diagnostics through `X-Pbio-Private-Cache: HIT` and never relaxes album access checks.

Critical cover, featured, and first two gallery photographs are stored as AVIF at every standard grid
width in addition to the existing JPEG variants. The ingest script generates them for new local
publishes, while the album reconciler backfills missing modern variants from R2 within its existing
generation budget and warms the image Worker's cache through its service binding after each generated
derivative. The job uses small 15-minute batches so each cursor advance completes within the Worker
CPU limit instead of risking a large hourly transform burst.

## Field Performance Telemetry

The base layout reports LCP, INP, and CLS through `/api/vitals`. The endpoint validates a small,
anonymous payload and writes it to the `pbio_web_vitals` Analytics Engine dataset through the
`WEB_VITALS` Worker binding. It stores route, viewport class, rating, navigation type, metric value,
and delta; it stores no cookies, full user agents, IP addresses, or visitor identifiers, and respects
the browser's Do Not Track setting.

Deploy `workers/images/` and `scheduled/reconcile-albums/` whenever album config, cover references,
or shared album access/image logic changes. Site Worker deploys do not update those standalone Workers.
After image Worker deploys, rerun `pnpm albums:probe` and `pnpm site:verify` against the relevant
Worker preview or production origin.

## Depot CI/CD

`.depot/workflows/ci.yml` runs format, generated-artifact checks, lint, image cache tests, Tracker
tests, Cloudflare config and R2 tests, deployment-baseline tests, standalone Worker dry runs, and
the site build. Verification runs `pnpm build` for PRs and `pnpm build --mode prod` for pushes
and manual dispatches. Both include `pnpm check`. A production build failure here skips deployment
so it does not count as a partial rollout for curation recovery. The deploy job rebuilds the
verified revision in production mode without repeating the type checks.

Production deployment runs after verification on pushes and PR merges to `main`
in the maintainer repository. Maintainers can also dispatch the workflow from `main`:

```sh
depot ci dispatch --org <depot-org> --repo paulbalaji/pbio.xyz --workflow ci.yml --ref main
# Only when intentionally rebuilding live R2 curation from committed config:
depot ci dispatch --org <depot-org> --repo paulbalaji/pbio.xyz --workflow ci.yml --ref main --input publish_site_config=true
depot ci workflow list --org <depot-org> --repo paulbalaji/pbio.xyz
```

Track the returned run using `depot ci status <run-id> --org <depot-org>` and
`depot ci logs <run-id> --org <depot-org> --job deploy`. Retry only failed jobs with
`depot ci retry <run-id> --failed --org <depot-org>`.

Production rollout is ordered:

1. Deploy `pbio-xyz-images` with the current album allowlist.
2. Purge the zone cache when album access/image policy files (including the tracker poster map
   and `shared/images/tracker-poster*`) changed, after a failed rollout, or when the deployment
   baseline is unknown.
3. Deploy `pbio-reconcile-albums`.
4. Rebuild and upload `manifests/site/v1/*.json` only when committed curation config changes, or
   manual dispatch explicitly selects `publish_site_config`. Purge images again after cover-preview
   changes or explicit config republishing, because preview access also reads the live R2 cover map.
5. Build production, deploy `pbio-xyz-www-redirect`, then deploy `pbio-xyz-site`.
   CI uses `--defer-probes` to wait for the build before handing off to separate smoke, album and
   cache steps. The default local deploy still runs all three.
6. Run bounded site/album probes and cache warming against the actual production Worker at
   `https://pbio-xyz-site.pbio.workers.dev`, then check canonical DNS/homepage/www aliases.

Cloudflare Bot Fight Mode remains enabled on `pbio.xyz` and may challenge cloud-runner traffic.
CI explicitly sets `SITE_DEPLOY_VERIFY_ORIGIN=https://pbio-xyz-site.pbio.workers.dev` to verify the
actual production deployment and its bindings through its already-enabled Worker URL. A challenged
public zone still needs separate verification of canonical HTTP behavior.

The public alias check still runs. Only in Depot CI with `PRODUCTION_ALLOW_BOT_CHALLENGE=1`, a `403`
with the `cf-mitigated: challenge` header is reported as a warning/known limitation in logs and the
run summary. Ordinary `403`, other errors, wrong redirects, and DNS failures still fail deployment.
Warnings state that canonical HTTP behavior could not be verified from the runner; they never
claim that those public checks passed. Local/manual deployment verification remains strict and
uses `https://pbio.xyz` by default. Keep public browser checks for canonical behavior after a release.

Code-only rollouts preserve live R2 curation, including independent JSON edits. A committed change
to `config/albums.ts`, `config/album-covers.ts`, `config/projects.ts`, `config/carousels.ts`, or the
site-config builder intentionally republishes all three curation documents from committed config.
Keep those fallback files current before such a change. To retry a failed deployment, use the Depot CI failed-job retry to retain the original change detection; manual dispatch needs `publish_site_config`
selected when recovering a failed config publish.

Change detection walks the last 100 first-parent revisions and reads their GitHub check results.
Only `CI / deploy` from the Depot app (219785) and the previous `Deploy production` job from
GitHub Actions (15368) count as production history. Running/skipped jobs, PR previews, and matching
names from other apps are ignored. The latest completed release attempt on each revision wins;
failed revisions since the last success are considered when restoring curation after a partial
rollout. This keeps skipped/intermediate config changes in the next successful release. Without a
successful baseline, a push bootstraps from its previous commit; initial manual dispatch preserves
curation unless explicitly asked to republish it. Depot doesn't create GitHub deployment-environment
records, so rollout status is the `CI / deploy` check and the Depot job's probes and summary.

Production runs are serialized and never cancelled midway by a newer push. The job has a 30-minute
limit to bound hung deploy and probe commands. Pull request checks have no deployment credentials.
A manual preview shares production R2 and image services, so a new album allowlist can be validated
there after the production image Worker has the current policy.

All workflows run in the personal `pbio` Depot organization (`<depot-org>`) on
`depot-ubuntu-24.04`. There are no container-image builds or Dockerfiles in this repository.
The Depot Code Access app supplies the repository token. CI uses `contents: read` and `checks: read`;
the scheduled refresh separately requests repository writes. `main` requires `CI / verify` from
the Depot app; admin enforcement stays off to retain direct production iteration, and force pushes
and deletion stay disabled. Production still runs only after
verification and uses the existing serialized rollout, cache purges, R2 change detection, and probes.

Configure these secrets for the **production deployment job** in Depot CI:

- `CLOUDFLARE_API_TOKEN` — an account-owned token limited to the pbio account, with:
  - Account: `Workers Scripts:Write` (legacy UI: Edit)
  - Account: `Workers R2 Storage:Write` (legacy UI: Edit), for direct site-config object uploads
  - Account: `Account Settings:Read`
  - Zone `pbio.xyz`: `Workers Routes:Write`, `Zone:Read`, and `Cache Purge`
- `CLOUDFLARE_ACCOUNT_ID` — `<account-id>`
- `ALBUM_PROBE_CONFIG` — private fixture JSON for `pnpm albums:probe`. CI requires the string fields
  `PASSWORD_KEY`, `UNLISTED_SLUG`, `UNLISTED_KEY`, and `UNLISTED_SOCIAL_PREVIEW_KEY`. The maintainer
  can supply `PASSWORD_SLUG` and `PASSWORD` from the password manager for a manual end-to-end login
  and authenticated image check.

The rollout does not create or bind queues and needs no Queues permission. Analytics Engine is an existing Worker
binding and needs no direct dataset-management permission. DNS Edit, Pages, KV, and token-management
permissions are unnecessary. Existing Worker secrets, including `ALBUM_AUTH_SECRET`, `ALBUM_PASSWORD_HASHES`, and
`PRIVATE_ALBUMS`, stay on Cloudflare.

Missing repository credentials fail deployment with an explicit error instead of a successful skip.
No local Cloudflare OAuth session or photo source folders are used by Depot CI. New original photo
ingest still needs its source files uploaded to R2 before the code change is merged; existing
R2-backed content and metadata can be maintained entirely from cloud sessions.

Official references: [Depot CI](https://depot.dev/docs/ci/quickstart),
[Depot compatibility](https://depot.dev/docs/ci/compatibility),
[Worker permissions](https://developers.cloudflare.com/workers/authorization/),
[Queue lookup permissions](https://developers.cloudflare.com/api/resources/queues/methods/list/), and
[GitHub deployment concurrency](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/control-deployments).

Retain the old `pbio-xyz` Pages project while the Worker migration is being verified.

## Worker Cutover And Rollback

Production apex traffic is intercepted by the `pbio-xyz-site` route in `cloudflare.config.ts`, while
`pbio-xyz-www-redirect` owns `www.pbio.xyz/*`. Keep the Worker routes active during recovery.

Before changing production routes, deploy and verify the route-less preview:

```sh
pnpm deploy:preview
SITE_SMOKE_ORIGIN=https://pbio-xyz-site-preview.pbio.workers.dev pnpm site:smoke
ALBUM_PROBE_ORIGIN=https://pbio-xyz-site-preview.pbio.workers.dev pnpm albums:probe
```

Production cutover is a normal Worker deploy:

```sh
pnpm run deploy
pnpm production:verify
```

The deploy script installs the `www` redirect Worker before updating the apex site Worker. If the
site deploy then fails, `www` still redirects to the last known-good apex instead of falling through
between route owners.

The more specific `pbio.xyz/r2/*` route remains owned by `pbio-xyz-images`; the site Worker's
`pbio.xyz/*` route handles everything else. Compatibility redirects are Static Assets rules and run
without invoking Astro. Verify the homepage, `www` canonical redirect, and an exact modern derivative.

For recovery, redeploy a Worker revision that uses private gallery bindings and has passed the
production access probes. Check the site and image Workers together and preserve the existing R2
curation. Older Pages and Worker revisions predate those access controls and need a fresh audit
before serving production traffic.
