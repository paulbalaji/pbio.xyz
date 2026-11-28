# Product

## Register

brand

## Users

Visitors are people who already know Paul or discover his work through social links: friends,
collaborators, potential freelance clients, and people following his work around crypto, tech,
football, photography, and F1. A second user group is private gallery recipients who need a
low-friction way to view a shoot.

## Product Purpose

`pbio.xyz` is a photography-first personal site and portfolio platform. It should make Paul's visual
work the front door, preserve the current personal context, and support public, unlisted, and
password-protected gallery projects without adding operational overhead.

The site should not be one long homepage. Keep the public story focused on `/`, `/projects`, and
`/about`, with `/tracker` as a secondary personal surface. Project routes can support galleries, media links, mixed work, essays, and delivery, but
they should not compete as a separate `/albums` primary navigation surface.

## Brand Personality

Observed, technical, tactile, sharp.

The site should feel like camera glass, night streets, and illuminated edits: image-led, precise, saturated, and a little edgy. It should not feel like a generic software engineer profile with a gallery tab.

## Anti-references

Avoid generic portfolio-template cards, resume-first layouts, stock SaaS gradients, beige editorial
templates, black-and-white-only restraint, decorative glassmorphism, huge profile-card heroes, and
repeated icon-card grids. Glass-inspired details should feel like lens material around photographs,
controls, navigation, or image metadata.

## Design Principles

Show the photographs before explaining the person.

Keep engineering context present but secondary, folded into About rather than a dedicated resume-like page.

Make every operational surface folder-driven and Cloudflare-native.

Use R2-hosted manifests as the album source of truth: public pages should not list R2 dynamically,
served image keys should be opaque hashed keys sorted by capture timestamp rather than sequential
camera filenames, and full generated image lists should not be committed to git.

Move album reconciliation toward backend cronjobs: scan source/ingest prefixes, generate manifests,
then let the site consume the private R2 manifest. Use Cloudflare image transformation at the access
boundary for derivatives instead of committing generated image lists or thumbnail files to git.

Treat the image Worker route as the access-control boundary. Public albums can cache aggressively,
unlisted albums are link-only, and password albums must enforce a real session before any image
route reads from R2.

Use visual flare as a material, not decoration.

Treat mobile and tablet as first-class gallery experiences.

## Accessibility & Inclusion

Target WCAG AA contrast. Preserve readable copy over photography with real overlays, not hope. Respect `prefers-reduced-motion`, avoid content hidden behind animation, keep focus states visible, and provide useful alt text for all images.
