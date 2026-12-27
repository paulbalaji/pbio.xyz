#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
read -ra targets <<< "$SITES"
for site in "${targets[@]}"; do
  (
    cd "$site"
    case "$site" in
      code) node build.mjs; assets=dist ;;
      lab|flowstate) assets=public ;;
      hyperlane)
        node build.mjs
        assets=dist
        # Bundle the latest successful refresh as the offline fallback.
        git show origin/hyperlane-activity:activity.json > dist/activity.json
        ;;
      *) exit 1 ;;
    esac
    ../../node_modules/.bin/cf deploy "$assets" --message "git:$GITHUB_SHA"
  )
done
