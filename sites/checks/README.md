# Browser checks

From the repository root, install dependencies with `pnpm install --frozen-lockfile` and browsers with `pnpm exec playwright install chromium webkit`. Run the commands below from `sites/checks/`.

- `pnpm test` captures the first viewport of each project in Chromium and WebKit at 1504 × 862, 1280 × 720, 820 × 1024, 390 × 844 and 844 × 390. It checks controls, horizontal overflow, images, console exceptions and sharing metadata. Chromium also compares with committed references and runs axe on desktop and phone.
- `pnpm test hopfield lab` targets selected live sites. Before publishing, serve the built files locally and point the test at them, e.g. `pnpm test hopfield=http://127.0.0.1:8080/`. Each name in `sites.mjs` accepts an origin override.
- `pnpm run cards http://127.0.0.1:8080/` exercises pointer scrubbing, filtering, keyboard focus, reduced motion and the script-free fallback on Code.
- `pnpm run measure code lab` runs three fresh Chromium contexts per site at 1366 × 768. Omit names for all sites. Each JSON line records load and first contentful paint in ms, visible resource timing transfer bytes and encoded JS bytes after 850 ms, then renderer main-thread busy percentage and animation-frame opportunities per second over 1.6 s. The second sample measures busy time at the bottom. Cross-origin timing restrictions can hide bytes. Frame callbacks do not measure GPU throughput.

The Linux runner uses a virtual display for public pages. Allonsy promotes the current OS download and uses system fonts, so it has separate Linux and macOS references. Review both sets when changing that page.

Review the full captures in `results/` or the workflow artifact. The references store the mean colour of each 8 × 8 pixel tile. A run fails if over 2.5% of tiles differ by more than 56 in any colour channel. Pink marks changed areas in the diff. For an intentional change, inspect the results first, run `pnpm test --update code` for the affected project only, review the reference diff and rerun without `--update`.
