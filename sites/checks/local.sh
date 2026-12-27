#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
node ../code/build.mjs
node ../hyperlane/build.mjs
node --test ../hyperlane/scripts/activity.test.mjs flowstate.test.mjs

servers=()
trap 'kill "${servers[@]}" 2>/dev/null || true' EXIT
serve() {
  python3 -m http.server "$1" --bind 127.0.0.1 --directory "$2" >/dev/null 2>&1 &
  servers+=("$!")
  curl -fs --retry 4 --retry-connrefused "http://127.0.0.1:$1/" -o /dev/null
  kill -0 "${servers[${#servers[@]}-1]}"
}
serve 18080 ../code/dist
serve 18081 ../lab/public
serve 18082 ../hyperlane/dist
node cards.mjs http://127.0.0.1:18080/
node visual.mjs code=http://127.0.0.1:18080/ lab=http://127.0.0.1:18081/ hyperlane=http://127.0.0.1:18082/
