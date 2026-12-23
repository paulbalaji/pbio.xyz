#!/usr/bin/env bash
# Print the production targets for a push/PR diff or one manual dispatch.
set -euo pipefail
gallery=false
checks=false
sites=""
if [[ $GITHUB_EVENT_NAME == workflow_dispatch ]]; then
  case "${TARGET:-gallery}" in
    gallery) gallery=true ;;
    code|lab|hyperlane) sites=$TARGET ;;
    previews) ;; # Live checks only.
    *) exit 1 ;;
  esac
else
  git cat-file -e "$BASE^{commit}"
  if [[ $GITHUB_EVENT_NAME == pull_request ]]; then
    BASE=$(git merge-base "$BASE" HEAD)
  fi
  if ! git diff --quiet "$BASE" HEAD -- sites .depot/workflows/ci.yml .github/workflows/hyperlane-activity.yml pnpm-lock.yaml; then
    checks=true
  fi
  if ! git diff --quiet "$BASE" HEAD -- . ':!sites' ':!.github/workflows/hyperlane-activity.yml'; then
    gallery=true
  fi
  for name in code lab hyperlane; do
    paths=("sites/$name" ":!sites/$name/README.md" ":!sites/$name/scripts")
    if [[ $name == code ]]; then
      paths+=(public/project-covers/neuro.png public/project-covers/{silvergrain,loom}.svg)
    fi
    if ! git diff --quiet "$BASE" HEAD -- "${paths[@]}"; then
      sites="${sites:+$sites }$name"
    fi
  done
fi
echo "checks=$checks"
echo "gallery=$gallery"
echo "sites=$sites"
