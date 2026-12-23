# Agent Notes

## Project

`pbio.xyz` is a photography-first personal site and Cloudflare gallery platform for Paul Balaji. The homepage should lead with photography while preserving the current-site context: software engineer, freelance photographer, permissionless interoperability, crypto, tech, football, photography, and F1.

The public IA is intentionally small. Keep the homepage as an image-led front door, route work to
`/projects`, keep the media tracker on `/tracker`, and keep personal/engineering context on `/about`.
Project routes may exist for photo galleries, media links, mixed work, essays, and delivery, but do
not put `/albums` in primary navigation unless explicitly requested. Keep `/portfolio`,
`/photography`, `/albums`, `/collections`, and `/album/*` as compatibility redirects
(`public/_redirects`) rather than primary surfaces.

Read `INITIAL_PROMPT.md`, `PRODUCT.md`, and `DESIGN.md` before making product or design changes.
Read `DEVELOPMENT.md` before debugging, deploying, or changing Cloudflare/runtime behavior.
Read `RUNBOOK.md` before uploading albums, changing album covers, or updating project collections.
Production operations are maintainer-only. Use `skills/pbio-gallery-publish/SKILL.md` for album
uploads, cover updates, R2 work, Worker deploys, and production verification.

## Subdomain sites

Keep sites that would otherwise have a dedicated `<name>.pbio.xyz` repository in this repo
under `sites/<name>/`. Give each site its own Cloudflare Worker and keep its public subdomain.
When a subdomain serves an existing standalone product, keep that product in its own repository.
See [sites/README.md](sites/README.md) for builds, checks and deployment.

## Operating Model

Default to rapid production iteration. This is a personal site with fast rollback/fix-forward
capability, so the preferred loop is:

```sh
edit -> run scoped checks -> commit/push or merge to main -> Depot CI deploy -> inspect production -> fix forward
```

Use staging or long local debugging only when it answers a specific question faster than production
would, such as risky DNS/auth changes, isolated visual experiments, or a suspected secret/binding
issue. Do not spend time perfectly reproducing Cloudflare/R2 behavior locally when a quick `main`
deploy and production check is acceptable.

Commit and push regularly. Keep changes reviewable, but bias toward shipping to `main`/production
and correcting quickly over holding polished work in an uncommitted local state.

Depot CI rolls out the affected sites after a push or PR merge to `main`; no local computer
or Cloudflare CLI login is needed. Wait for the CI production deployment and probes before calling work
shipped. CI probes the actual production Worker at `pbio-xyz-site.pbio.workers.dev`; canonical
HTTP checks report explicit Cloudflare bot-challenge warnings when the runner is blocked. Keep Bot
Fight Mode enabled and do not claim challenged public checks passed. Manual local deployments keep
strict canonical checks. Missing `CLOUDFLARE_API_TOKEN` or `CLOUDFLARE_ACCOUNT_ID` repository secrets fail the job.
Use the CI workflow's manual dispatch on `main` to redeploy, selecting `publish_site_config` only
when intentionally rebuilding live R2 curation from committed config. New original photo ingest
still needs access to the source exports; existing R2-backed site/config edits do not.
Do not add scheduled redeploys: a deployment should only happen because something changed.
Tracker in-progress state is authored data, not derived from dates; only upcoming-vs-aired seasons
use the build date and move on the next push.
Always show in-progress Tracker titles (including rewatches) first in every collection list;
within active and finished groups, sort by latest activity, then title.

## Tooling

Use `pnpm` only. Do not use npm or yarn for project installs or scripts.

The project targets Node 26:

```sh
nvm use
```

Expected commands:

```sh
pnpm install
pnpm dev
pnpm check
pnpm lint
pnpm format:check
pnpm build
```

Formatting uses Oxfmt and linting uses Oxlint. Keep scripts passing before commit.

Use Conventional Commits for all commit messages and PR titles. See `CONTRIBUTING.md` for allowed types and examples.

Do not reintroduce Impeccable as a project dependency unless explicitly requested. It was useful for initial context, but the active art direction is sharper than its default guidance.

## Stack

- Astro on Vite
- Cloudflare Workers and static assets via `@astrojs/cloudflare`
- Cloudflare R2 for album storage
- Cloudflare image transformations through Worker routes
- No database or CMS for V1

## Design

The visual system should evolve the current `pbio.xyz` look: compact personal identity, centered avatar/profile energy, mostly square glass controls with tiny corner curves, real photography, saturated OKLCH page tints, and concise copy. Avoid beige editorial templates, generic software portfolio cards, black-and-white-only restraint, tame glassmorphism, pill-heavy UI, and repeated icon-card grids.

Use Manrope for headings, body copy, UI labels, actions, navigation, and the softer "Hey I'm Paul" moment. The active system is intentionally one font family for now; do not reintroduce novelty display fonts, Geist, or Instrument Serif unless explicitly requested.

Responsive behavior matters: check desktop, tablet/iPad, and mobile. Avoid text overlap, horizontal overflow, and unstable image crops.

## Implementation Notes

Keep public project data in `config/projects.ts`, album/gallery storage data in `config/albums.ts`,
and homepage carousel data in `config/carousels.ts`.

Keep source directories and original filenames in ignored `config/album-sources.local.json`.
Set `publishCover: true` only for sources intended for public listing. Keep full album image
manifests out of git. `pnpm albums:manifest` should write ignored JSON
manifests under `tmp/album-manifests/`, uploadable manifest objects under
`manifests/albums/<slug>.json`, and only a small public cover map in `config/album-covers.ts`. Do
not hand-write sequential camera filenames into pages. Local export folders are an ingest source,
not the durable source of truth and must never be deleted by repo tooling. The manifest builder may
fall back to existing R2 manifests when exports have been moved off-machine. For new album publishes,
use `pnpm albums:manifest:variants -- --upload-slug <slug>` followed by `pnpm albums:upload` so
originals, manifests, and rendered variants are available immediately. Use `pnpm albums:cleanup`
only after upload and verification; it must remove generated repo artifacts only, never source
photographs.

The backend cutover path is `scheduled/reconcile-albums/`. Keep extending that Worker for source
and manifest reconciliation rather than committing large generated lists to git. It currently audits
manifest-listed originals and variants and can generate missing variants within a per-run budget, but
it is a backstop rather than the fast publish path. Deploy `workers/images/` and
`scheduled/reconcile-albums/` whenever album config or shared album access code changes. The
production Depot job deploys these standalone Workers before the site. A manual site-only deploy
does not update them.

For any new album slug or album visibility change, do not treat the publish as complete until the
standalone image Worker has been deployed and the exact new cover derivative returns `200` on
production. A broken project-card image usually means the site Worker has the new config but
`pbio-xyz-images` is still running an older album allowlist.

Keep shared album/image/auth logic under `shared/`.

Do not serve arbitrary R2 keys. The `/r2/*` route must only serve manifest-listed objects and must
check album visibility before reading from R2. Password albums require a verifier in
`ALBUM_PASSWORD_HASHES` and the shared `ALBUM_AUTH_SECRET`. Keep hidden album records and their
preview references in `PRIVATE_ALBUMS`. Protected assets fail closed and use private/no-store cache
headers.
Keep the `photo-gallery-weur` R2 bucket private with no public development URL or direct public R2 custom
domain.

The one non-album exception is Tracker posters: `/r2/tracker/posters/*` serves only content-hashed
keys listed in `config/tracker-posters.ts` (generated by `pnpm tracker:posters:upload`), at the
240/400/720 widths, with public immutable caching. Poster map changes need the standalone image
Worker deployed (CI does this on every `main` push). Tracker data lives in `config/tracker/`; keep
it public-only (no provider exports, episode detail, gamertags or removed titles) and never import
`@config/*` into `src/scripts/tracker.ts`.

Gallery project pages should show photographs at their native aspect ratios. Do not crop every image
into a fixed shared ratio.

Clicking a project photograph should open a fullscreen viewer: dim/fade the page background, fit the
selected image by whichever viewport dimension constrains it first, keep previous/next controls off
the image, and support left/right arrow keys plus horizontal swipes. Do not show filename captions
unless a real captions feature is added.

Cloudflare-facing Workers live in `workers/` and `scheduled/`. Preserve clear boundaries for auth,
image delivery, and reconciliation.

The site deliberately has no photo downloads (no original or whole-album ZIP routes). Paul shares
originals on request, so do not rebuild download routes, buttons, or ZIP generation unless he asks.

Do not commit transient output such as `dist/`, `.astro/`, `.wrangler/`, `.cloudflare/`, `tmp/`,
`node_modules/`, or generated AI-tooling directories.
