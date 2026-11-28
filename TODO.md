# TODO

Open work only. Standing policy lives in `AGENTS.md`, `DESIGN.md`, and `PRODUCT.md`; operations live
in `DEVELOPMENT.md` and `RUNBOOK.md`. Git history records completed work, so tick items here and
prune them rather than keeping a log.

## Open

- [ ] Check safe areas on a real iPhone/iPad (emulated audit and fixes shipped in `ade681c`):
      viewer scroll lock, landscape Dynamic Island clearance, and the home-screen web app header.
- [ ] Delete the orphaned `photo-gallery-zip-jobs` queue once the `pbio-xyz` Pages rollback project
      is retired: its production/preview deployments still bind `ZIP_QUEUE`, which blocks deletion.
      The `pbio-zip-generator` and `pbio-reconcile-zips` Workers are already deleted.

## Maybe Later

- [ ] Validate that covers referenced by the R2 site config have their `480`/`900`/`1400` variants
      before `pnpm site-config:upload` publishes them.
- [ ] Add a small CLI for adding an existing album to a collection in the R2 site config without
      hand-editing JSON.
