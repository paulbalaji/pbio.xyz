# Photography-First Personal Site & Gallery Platform - Implementation Specification

## Overview

Build a photography-first personal website and gallery platform for `pbio.xyz` using Cloudflare and GitHub.

The homepage should feel like a photographer's site first, not a software engineer profile with a gallery attached. It should still preserve the useful positioning from the current website:

- Paul Balaji
- Software Engineer & Freelance Photographer
- Working on permissionless interoperability
- Interested in crypto, tech, football, photography, and F1
- Links to Twitter/X, Instagram, LinkedIn, and GitHub

The first viewport must make the photography signal obvious through strong image-led composition, featured photographs, and tasteful interaction. Engineering context belongs in supporting pages and concise copy.

Primary goals:

- Zero operational complexity
- Folder-driven content management
- Optimized image delivery without manual resizing
- Public, unlisted, and password-protected albums
- Homepage carousels
- Album sections based on folder hierarchy
- Optional original downloads
- Optional whole-album downloads
- Automatic ZIP generation
- No database required for V1
- No admin UI required for V1
- Photography-forward homepage that works beautifully on desktop, mobile, and tablet
- Focused public information architecture: `/`, `/photography`, and `/about`; album routes exist for sets/delivery but are not primary navigation
- High-quality design system with squared-off glass/lens visual flare, tiny corner curves, and photo-reactive color
- Excellent linting, formatting, type checking, and repeatable local workflows
- GitHub Actions CI/CD and loose branch protection that still allows direct pushes to `main` during rapid development

Assumptions:

- GitHub repository already exists
- Cloudflare account already exists
- Wrangler CLI is already configured and authenticated
- Domain configuration can be performed via Cloudflare
- The production site deploys from the `main` branch

---

# Product Direction

## Homepage Priority

The homepage should prioritize:

1. A strong photography-led hero
2. Concise identity: Paul Balaji, software engineer and freelance photographer
3. Image-led links into the deeper pages

Substantial sections should live on their own pages:

- `/photography`: featured photographs and recent edits
- Album routes: public sets and private/client delivery direction, reached from photography when needed
- `/about`: concise context and social links

Avoid a generic landing page, oversized marketing copy, a profile-card-only layout, or obvious copy explaining that the site is a personal site. The site should immediately show the work.

## Visual Direction

The design should be square, tactile, glassy, and photo-led while still feeling like an evolution of the current `pbio.xyz`:

- Large photography surfaces
- Tight, confident typography using free/open Google Fonts
- Restrained copy
- Manrope for the main display type, body type, UI labels/actions, and the softer "Hey I'm Paul" moment
- Avoid novelty display fonts in navigation, buttons, and chips unless they are re-approved
- Saturated photo-reactive page tints instead of black-and-white-only restraint
- Glass/lens UI treatments for controls, overlays, navigation, carousel affordances, and album metadata

Use the Aave Glass article as inspiration, not as something to copy wholesale. Glass effects should be purposeful, legible, cool, and mostly square with tiny corner curves from top to bottom. Prefer performant, cross-browser effects that feel like lens material around real content rather than tame decorative blur, flat badges, purple/blue border styling, pill shapes, or harsh angular panels.

Responsive requirements:

- Desktop: immersive image-led layouts with strong rhythm and generous whitespace
- Tablet/iPad: preserve editorial feel without cramped controls or awkward crops
- Mobile: prioritize fast scrolling, readable type, useful navigation, and stable image aspect ratios

---

# Tooling & Stack

Use this stack unless a strong implementation reason says otherwise:

- Package manager: `pnpm`
- Runtime target: Node.js 26, with an `.nvmrc` or equivalent version file
- Frontend: Astro on Vite
- Hosting: Cloudflare Pages
- Edge/API: Cloudflare Workers or Pages Functions
- Storage: Cloudflare R2
- Image delivery: Cloudflare Image transformations through a Worker route
- Jobs: Cloudflare Queues plus scheduled Worker for ZIP reconciliation
- Linting: Oxlint
- Formatting: Oxfmt
- Type checking: TypeScript strict mode and `astro check`
- CI/CD: GitHub Actions
- Branch protection: loose protection for `main` that prevents deletion/force-push mistakes but does not require PRs while rapid iteration continues

Create and maintain:

```txt
PRODUCT.md
DESIGN.md
AGENTS.md
```

Do not make Impeccable a project dependency unless explicitly requested. It was useful for initial context, but the active art direction should not defer to its defaults.

The repo should expose scripts for:

```txt
pnpm dev
pnpm build
pnpm check
pnpm lint
pnpm format
```

---

# High-Level Architecture

```txt
GitHub
  ↓
Cloudflare Pages
  ↓
Frontend

Cloudflare Worker / Pages Functions
  ↓
Album API
Image API
Auth
Download API

Cloudflare R2
  ↓
Photos
Generated ZIPs

Cloudflare Images
  ↓
Dynamic image resizing

Cloudflare Queues
  ↓
ZIP generation jobs

Scheduled Worker
  ↓
ZIP reconciliation
```

---

# Technology Choices

## Frontend

Recommended:

- Astro
- Vite
- TypeScript
- pnpm

Alternative acceptable choices:

- Next.js (static export)
- SvelteKit

Do not use:

- React SPA-only architecture
- Database-backed CMS

Reason:

This is primarily a content browser.

Most content is static.

---

# Core Concepts

There are two content types:

## Carousels

Used on homepage.

Examples:

- Featured
- Recent Favorites
- Japan Preview
- Family Preview

Carousels point at folders.

---

## Albums

Album pages.

Examples:

```txt
/album/japan-2026
/album/family-summer
/album/client-shoot
```

Albums point at folders.

---

# Storage Layout

Single R2 bucket:

```txt
photo-gallery/
```

Structure:

```txt
albums/
  japan-2026/
    001-cover.jpg

    01-tokyo/
      001.jpg
      002.jpg

    02-kyoto/
      001.jpg
      002.jpg

    03-osaka/
      001.jpg

    _generated/
      album.zip
      album.zip.json

  family-summer/
    ...

carousels/
  homepage/
  featured/
```

---

# Folder Naming Convention

Albums:

```txt
albums/japan-2026/
```

Sections:

```txt
01-tokyo/
02-kyoto/
03-osaka/
```

Display names:

```txt
01-tokyo     -> Tokyo
02-kyoto     -> Kyoto
03-osaka     -> Osaka
```

Ordering comes from numeric prefixes.

Never rely on upload order.

---

# Album Configuration

Location:

```txt
config/albums.ts
```

Example:

```ts
export const albums = {
  "japan-2026": {
    title: "Japan 2026",
    description: "Tokyo, Kyoto, Osaka",
    prefix: "albums/japan-2026/",
    visibility: "public",

    downloads: {
      originalPerImage: false,
      wholeAlbum: false,
    },
  },

  "family-summer": {
    title: "Family Summer",
    prefix: "albums/family-summer/",
    visibility: "unlisted",

    downloads: {
      originalPerImage: false,
      wholeAlbum: false,
    },
  },

  "client-shoot": {
    title: "Client Shoot",
    prefix: "albums/client-shoot/",
    visibility: "password",

    passwordHash: "...",

    downloads: {
      originalPerImage: true,
      wholeAlbum: true,
    },
  },
};
```

---

# Visibility Model

## Public

Visible on homepage.

Accessible via URL.

Example:

```txt
/album/japan-2026
```

---

## Unlisted

Not shown anywhere publicly.

Accessible if URL known.

Example:

```txt
/album/family-summer
```

---

## Password

Not shown publicly.

Accessible only after password verification.

Example:

```txt
/album/client-shoot
```

---

# Authentication

Password albums only.

No user accounts.

No OAuth.

No email login.

Flow:

```txt
Visit album
  ↓
Enter password
  ↓
Worker validates hash
  ↓
Set secure cookie
  ↓
Access granted
```

Cookie:

```txt
album_auth_<slug>
```

Requirements:

- HttpOnly
- Secure
- SameSite=Lax

---

# Homepage And Pages

Homepage contains a focused front door. It should not contain every section inline.

## Photography-Led Hero

The hero should establish Paul as a photographer immediately.

Requirements:

- Image-first or image-dominant composition
- Clear text: "Paul Balaji"
- Mention "Software engineer and freelance photographer"
- Concise supporting copy only
- Calls to view photographs and about/context
- No generic marketing hero card

Hero content must leave a hint of the next section visible on common laptop, desktop, tablet, and mobile viewport heights.

## Dedicated Pages

Create separate routes for:

- `/photography`
- `/albums`
- `/about`

Use the homepage to route visitors into the public story: photography first, about second. Albums exist for sets and delivery, but they should not be primary navigation unless that becomes the main visitor journey.

## Photography Page

Use carousels configured in:

```txt
config/carousels.ts
```

Example:

```ts
export const carousels = {
  featured: {
    title: "Featured",
    prefix: "carousels/featured/",
  },

  japanPreview: {
    title: "Japan",
    prefix: "albums/japan-2026/",
    limit: 12,
  },
};
```

---

## Albums Page

Albums page should show:

```txt
Public Albums
```

Generated from album config.

Exclude:

- unlisted
- password

## About / Engineering Context

Keep this concise and route it to `/about`. The site should acknowledge the current profile content and engineering work, but it should not become a resume or software portfolio.

---

# Album Page Structure

Example:

```txt
Japan 2026

Hero Image

Overview

Tokyo
  photos

Kyoto
  photos

Osaka
  photos
```

Sections are generated from immediate child folders.

Rule:

```txt
album
  -> section
      -> images
```

No nested subsections in V1.

---

# Image Delivery

IMPORTANT:

Do not create thumbnails locally.

Do not resize locally.

Do not generate display versions.

Store whatever Lightroom exports.

Examples:

```txt
3 MB JPEG
10 MB JPEG
30 MB JPEG
```

All acceptable.

---

# Dynamic Image Resizing

Use Cloudflare Images transformations.

Frontend requests:

```txt
/img/path/to/image.jpg?w=320
/img/path/to/image.jpg?w=800
/img/path/to/image.jpg?w=1600
/img/path/to/image.jpg?w=2400
```

Worker:

1. Reads image from R2
2. Validates permissions
3. Applies Cloudflare image transformation
4. Returns transformed result

Supported variants:

```txt
thumb   320
small   800
medium  1600
large   2400
```

Do not allow arbitrary widths.

Prevent transformation explosion.

---

# Image Security

Public albums:

Direct access allowed.

Unlisted albums:

Direct access allowed.

Password albums:

Direct access forbidden without auth.

All protected images must pass through Worker authorization.

Never expose raw R2 URLs for protected content.

---

# Downloads

Per album:

```ts
downloads: {
  originalPerImage: boolean;
  wholeAlbum: boolean;
}
```

---

## Original Image Download

If enabled:

Show:

```txt
Download Original
```

in lightbox.

Endpoint:

```txt
/download/image/:album/:path
```

Returns original R2 object.

Checks permissions.

Sets:

```txt
Content-Disposition: attachment
```

---

## Whole Album Download

If enabled:

Show:

```txt
Download Album
```

Returns generated ZIP.

Checks permissions.

---

# ZIP Generation

ZIP files are generated automatically.

Never manually upload ZIPs.

---

# Generated Assets

Stored in:

```txt
_generated/
```

Example:

```txt
albums/japan-2026/

_generated/
  album.zip
  album.zip.json
```

---

# ZIP Manifest

Example:

```json
{
  "sourceHash": "sha256:abc123",
  "generatedAt": "2026-06-20T12:00:00Z",
  "fileCount": 250,
  "zipSize": 123456789
}
```

---

# ZIP Reconciliation

Scheduled Worker.

Runs hourly.

Process:

```txt
For each album
  ↓
Calculate source hash
  ↓
Read ZIP manifest
  ↓
Compare hashes
```

If different:

```txt
Queue ZIP generation job
```

---

# Source Hash

Hash metadata only.

Do NOT hash image bytes.

Use:

```txt
key
etag
size
uploaded timestamp
```

Sorted.

Concatenated.

SHA256.

---

# Queue-Based ZIP Generation

Architecture:

```txt
Scheduled Worker
  ↓
Queue
  ↓
ZIP Generator Worker
  ↓
R2
```

Worker receives:

```json
{
  "albumSlug": "japan-2026"
}
```

Generates:

```txt
album.zip
album.zip.json
```

---

# ZIP Status

Possible states:

```txt
missing
fresh
stale
generating
failed
```

Expose status through API.

Frontend behavior:

```txt
fresh       -> show download
generating  -> preparing download
failed      -> unavailable
```

---

# APIs

## Get Public Albums

```txt
GET /api/albums
```

Returns:

```json
[]
```

Only public albums.

---

## Get Album

```txt
GET /api/albums/:slug
```

Returns:

```json
{
  "title": "",
  "sections": []
}
```

Checks visibility.

---

## Album Authentication

```txt
POST /api/albums/:slug/auth
```

Body:

```json
{
  "password": "..."
}
```

Sets auth cookie.

---

## Image Endpoint

```txt
GET /img/*
```

Parameters:

```txt
?w=320
?w=800
?w=1600
?w=2400
```

Checks permissions.

Returns transformed image.

---

## Download Image

```txt
GET /download/image/*
```

Checks permissions.

Returns original.

---

## Download Album

```txt
GET /download/album/:slug
```

Checks permissions.

Returns generated ZIP.

---

# Performance Requirements

## Lazy Loading

All images:

```html
loading="lazy"
```

Required.

## Responsive Layout Stability

Use stable dimensions for gallery cards, carousel tiles, album covers, and controls:

- `aspect-ratio`
- fixed control sizes
- `minmax()` grid tracks
- predictable tablet breakpoints
- no overlapping text or controls
- no viewport-width font scaling

Test desktop, tablet/iPad, and mobile layouts before shipping.

---

## Responsive Images

Use:

```html
srcset sizes
```

Required.

---

## Virtualization

Large albums:

```txt
500+
1000+
2000+
```

Must not render all images immediately.

Load progressively.

---

## Caching

Public images:

```txt
Cache-Control:
public
max-age=31536000
immutable
```

Album APIs:

```txt
max-age=60
s-maxage=300
```

Protected content:

```txt
private
no-store
```

---

# EXIF

Display images should not expose GPS.

Preferred behavior:

Strip EXIF during Worker transformation if possible.

At minimum:

Never display EXIF data in UI.

---

# Repository Structure

```txt
src/
  pages/
  components/

config/
  albums.ts
  carousels.ts

workers/
  api/
  images/
  downloads/

queue/
  zip-generator/

scheduled/
  reconcile-zips/

shared/
  auth/
  albums/
  images/

PRODUCT.md
DESIGN.md
wrangler.toml
```

---

# Deployment

GitHub
↓
GitHub Actions checks
↓
Cloudflare Pages

Automatic deploy on main branch when Cloudflare GitHub secrets are present.

Branch protection should be loose during rapid development: prevent force-push/deletion mistakes, but keep direct pushes to `main` possible.

Infrastructure managed via Wrangler.

No manual Cloudflare dashboard configuration except:

- R2 bucket creation
- Queue creation
- Domain assignment

Everything else should be codified.

---

# Explicit Non-Goals (V1)

Do NOT build:

- user accounts
- comments
- likes
- image tagging
- AI search
- face recognition
- admin dashboard
- database
- CMS
- Lightroom plugin
- mobile app

Keep V1 folder-driven.

Folders are the CMS.

---

# Success Criteria

The following workflow should work:

```txt
Export photos from Lightroom
  ↓
Upload folder to R2
  ↓
Album automatically appears
  ↓
Sections inferred from folders
  ↓
Images resized automatically
  ↓
Public/unlisted/password rules enforced
  ↓
Whole-album ZIP automatically generated
  ↓
Clients can download originals if enabled
```

The entire system should operate with:

- GitHub
- Cloudflare Pages
- Cloudflare Workers
- Cloudflare R2
- Cloudflare Images
- Cloudflare Queues

and no additional infrastructure.

---

# Definition of Done

Before shipping:

- `pnpm install` succeeds
- `pnpm build` succeeds
- `pnpm check` succeeds
- `pnpm lint` succeeds
- `pnpm format` succeeds or reports no changes needed
- Visual review covers desktop, tablet, and mobile
- The homepage feels photography-first
- Main sections are split into dedicated pages
- Current `pbio.xyz` personal context is represented without dominating the photography
- Glass-inspired effects are sharp, legible, colorful, and responsive
- GitHub Actions CI exists
- `main` has loose branch protection without blocking direct pushes
- Changes are committed and pushed to GitHub
