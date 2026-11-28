# Design

## Overview

`pbio.xyz` evolves the current compact Showfolio-style identity: centered profile energy, soft
spacing, square glass controls with tiny corner curves, and direct copy. The homepage should still
feel recognisably like the old avatar/greeting/social-link page, but it now sits inside a richer
photo-led frame with recent projects visible nearby.

## Color

Use OKLCH tokens only in authored CSS. Avoid black-and-white-only restraint. Each page can set its own tone variables so the glass material responds to the photographs on that route.

```css
:root {
  --color-bg: oklch(0.085 0 0);
  --color-ink: oklch(0.965 0 0);
  --tone-a: oklch(0.64 0.18 185);
  --tone-b: oklch(0.7 0.18 46);
  --tone-c: oklch(0.57 0.2 316);
}
```

## Typography

Use free/open Google Fonts, but keep the live system deliberately narrow:

- Main display: Manrope
- Accent/caption: Manrope
- Body: Manrope
- UI labels/actions: Manrope

The font system should feel calmer and more human than the previous novelty/mono experiments. Keep the homepage role line compact. Body copy and controls should stay concise, readable, and close to the current `pbio.xyz` scale; avoid oversized marketing type.

## Layout

The homepage begins with an image-dominant hero and then points to the few destinations that matter:
portfolio and about. Keep the hero copy to a big "Hey, I'm Paul" line and the role list: software
engineer, photographer, videographer, musician. Projects are the public browsing unit: a project can
be a gallery, media link, mixed work, or essay-style page. Gallery projects preserve each
photograph's native aspect ratio instead of forcing every image into a shared crop. The gallery grid
should be large enough for browsing, row-major, and editorial without feeling random. Clicking a
project photo opens a fullscreen viewer with a faded backdrop, the image fitted front and center,
controls placed outside the image area, arrow-key navigation, and swipe navigation. Tablet layouts
should keep two-column rhythm where it remains comfortable; mobile should become a fast,
single-column gallery.

## Components

Navigation is a compact glass rail over the page, not a heavy header.

Buttons are squared-off, tactile controls with tiny corner curves and clear focus states.

Glass panels use squared-off lens overlays: translucent fill, blur, soft rim, chromatic tint, and content-aware color. The effect should feel polished and lively, not tame, flat, badge-like, pill-like, or reduced to purple/blue borders.

Use "portfolio", "projects", "photographs", "photos", or "edits" in user-facing copy. Avoid
"albums" for public IA unless referring to the internal storage/auth model, and avoid "frames".

Photo tiles expose labels and metadata on interaction where possible, but labels must remain readable without hover.

Project viewer captions should stay off by default until there is a real captions feature. Do not show
filenames, hashes, or object keys as user-facing copy.

## Motion

Use subtle transform and filter motion for photo tiles and controls on desktop only. Disable hover zoom on tablet and phone where hover states are synthetic. Respect reduced motion by removing transitions and animations. Do not gate content visibility behind JavaScript-triggered reveals.

## Responsive Behavior

Desktop: split hero with large type and full-height photography.

Tablet: preserve the hero composition with less aggressive type and stable cover crops.

Mobile: image first, then copy and controls; the header should scroll away instead of staying as a large fixed panel. Avoid overlapping nav, text overflow, and hidden primary actions.
