# Subdomain sites

Keep standalone pbio.xyz sites here. Each directory owns its public assets and Cloudflare configuration. Add future sites to `changes.sh`, `deploy.sh` and the CI target list, and include them in the browser checks.

| Site                                              | Worker         | Source                  | Original history or destination                                            |
| ------------------------------------------------- | -------------- | ----------------------- | -------------------------------------------------------------------------- |
| [code.pbio.xyz](https://code.pbio.xyz/)           | pbio-code      | [Code](code/)           | [af293f8](https://github.com/paulbalaji/code.pbio.xyz/commit/af293f8)      |
| [lab.pbio.xyz](https://lab.pbio.xyz/)             | pbio-lab       | [Lab](lab/)             | [4d74ada](https://github.com/paulbalaji/lab.pbio.xyz/commit/4d74ada)       |
| [hyperlane.pbio.xyz](https://hyperlane.pbio.xyz/) | pbio-hyperlane | [Hyperlane](hyperlane/) | [d945dd3](https://github.com/paulbalaji/hyperlane.pbio.xyz/commit/d945dd3) |
| [flowstate.pbio.xyz](https://flowstate.pbio.xyz/) | pbio-flowstate | [Redirect](flowstate/)  | [flowstate.rocks](https://flowstate.rocks/)                                |

From the repository root, run `pnpm install --frozen-lockfile`, `pnpm exec playwright install chromium webkit` and `bash sites/checks/local.sh`. This builds the sites, tests the flowstate redirect, activity generator and Code cards, and checks the three interactive sites in Chromium and WebKit. See [browser checks](checks/) for live tests.

Depot CI verifies changes on pull requests. On main, the subdomains job deploys only sites whose published content, build or Worker configuration changed. A change confined to this directory skips the gallery rollout. To redeploy one site, dispatch CI on main with its name as the target. The `previews` target checks all 14 live project sites without deploying.

GitHub Actions publishes [Hyperlane activity](https://github.com/paulbalaji/pbio.xyz/tree/hyperlane-activity) daily to a separate data branch. The site reads that branch directly and bundles its latest snapshot at deployment. The copy on main is a fixture for offline development.
