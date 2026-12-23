# pbio.xyz

The source code for [Paul Balaji’s personal site](https://pbio.xyz), a photography portfolio and media tracker built with Astro and Cloudflare Workers. This repository is a showcase for the live site. External contributions are closed.

## Run locally

Use Node 26.15.1 and pnpm 12.29.0. The Node version is pinned in `.nvmrc` and `.node-version`.

```sh
nvm use
pnpm install --frozen-lockfile
pnpm dev
```

Open the localhost URL printed by Astro. The homepage, projects, tracker, and about pages render without Cloudflare credentials. Gallery photographs and Tracker posters live in R2. A fresh local installation has an empty bucket, so those images and the gallery viewer need sample data to work. The runtime may warn about missing album secrets during local startup.

## Verify changes locally

```sh
pnpm format:check
pnpm artifacts:check
pnpm lint
pnpm images:cache:test
pnpm tracker:test
pnpm cloudflare:test
pnpm deployment:test
pnpm build
```

`pnpm build` includes the type check. The tests use local fixtures and require no Cloudflare credentials. For browser checks, install Chromium first with `pnpm exec playwright install chromium`.

## Layout

- [`sites/`](sites/) contains Code, Lab and Hyperlane, each served on its own subdomain.
- `src/` contains the Astro pages, API routes, and UI.
- `config/` contains the public galleries, project curation, and Tracker data.
- `shared/` contains gallery access checks and image delivery logic.
- `workers/` and `scheduled/` contain the standalone Cloudflare Workers.

The maintainer’s deployment and gallery publishing workflows are documented in [DEVELOPMENT.md](DEVELOPMENT.md) and [RUNBOOK.md](RUNBOOK.md).

Code and asset notices are documented in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
