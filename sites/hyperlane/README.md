# My work at Hyperlane

[hyperlane.pbio.xyz](https://hyperlane.pbio.xyz/) is a personal index of Paul Balaji’s public work in the Hyperlane GitHub organisation.

## Coverage

- Merged PRs authored by paulbalaji, grouped by merge date.
- Other authors’ PRs reviewed by paulbalaji, counted once per PR and grouped by the date the PR opened.
- Issues opened by paulbalaji, grouped by opening date.

All dates use UTC. Each entry links to its source. Selected work is curated in `public/index.html`. Each project links to merged public PRs authored by paulbalaji. Grouping the PRs into projects does not affect the totals. The totals exclude direct commits, individual comments and private activity.

## Refresh

GitHub Actions runs the public search at 04:17 UTC daily or on manual dispatch. Queries are restricted to public repositories in hyperlane-xyz. Only the repository slug, item number, title, date and category are published for each record. The job validates page totals, source URLs and uniqueness before replacing the snapshot. Incomplete searches leave the last good data intact.

The page reads the latest published snapshot from the `hyperlane-activity` branch and has a local copy from its last deployment. A new data snapshot needs no site deployment.

## Development

Run these commands with Node 26 from this directory.

```sh
node --test scripts/activity.test.mjs
node build.mjs
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

To refresh the data locally, run `node scripts/activity.mjs`. Local searches are anonymous and take several minutes.

Manrope and Space Mono are bundled with their SIL Open Font License notices.

The Hyperlane symbol and lettering are adapted from [Hyperlane Explorer’s public assets](https://github.com/hyperlane-xyz/hyperlane-explorer/tree/main/public/images) under [Apache 2.0](public/hyperlane-license.txt). The lettering is separated from the Explorer lockup and the symbol is recoloured for a dark background. This site is Paul’s personal contribution index.
