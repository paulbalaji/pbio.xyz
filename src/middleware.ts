import { defineMiddleware } from "astro:middleware";
import type { AlbumConfig } from "@config/albums";
import { getProjectBySlug } from "@config/projects";
import { getRuntimeAlbumBySlug } from "@shared/albums/config";
import { siteEnv } from "./lib/cloudflare-env";

const canonicalHost = "pbio.xyz";
const pagesHost = "pbio-xyz.pages.dev";
const publicPageCache = { maxAge: 60, swr: 240, tags: ["site-config"] };

const projectSlugForPath = (pathname: string) => {
  const match = pathname.match(/^\/project\/([^/]+)\/?$/);

  if (match) {
    try {
      return decodeURIComponent(match[1]);
    } catch {
      // Invalid percent-encoding is not a project slug.
    }
  }
};

const isPublicPagePath = (
  pathname: string,
  slug: string | undefined,
  album: AlbumConfig | undefined,
) => {
  if (pathname === "/" || pathname === "/projects") {
    return true;
  }

  if (!slug) {
    return false;
  }

  if (album) {
    return album.visibility === "public";
  }

  const project = getProjectBySlug(slug);

  return Boolean(
    project &&
    project.type !== "gallery" &&
    project.type !== "collection" &&
    project.listed !== false,
  );
};

const isRestrictedAlbum = (album: AlbumConfig | undefined) =>
  Boolean(album && (album.visibility !== "public" || album.listed === false));

const responseForBrowser = (response: Response, album: AlbumConfig | undefined) => {
  if (!response.headers.get("Content-Type")?.includes("text/html")) {
    return response;
  }

  const headers = new Headers(response.headers);
  headers.set(
    "Content-Security-Policy",
    "base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'",
  );
  // Browsers need to send the page's origin with the gallery password form.
  headers.set("Referrer-Policy", album?.visibility === "password" ? "same-origin" : "no-referrer");
  headers.set("X-Content-Type-Options", "nosniff");

  // Cloudflare-CDN-Cache-Control, emitted by Astro's cache provider, controls the
  // edge cache independently. Browsers should still revalidate navigations.
  if (isRestrictedAlbum(album)) {
    headers.set("Cache-Control", "private, no-store");
    headers.set("Cloudflare-CDN-Cache-Control", "private, no-store");
  } else {
    headers.set("Cache-Control", "private, no-cache");
  }

  if (album?.listed === false) {
    headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  }

  return new Response(response.body, {
    headers,
    status: response.status,
    statusText: response.statusText,
  });
};

export const onRequest = defineMiddleware(async (context, next) => {
  const { cache, request, url } = context;
  const acceptsHtml = request.headers.get("Accept")?.includes("text/html") ?? false;
  const isPageRequest = request.method === "GET" || request.method === "HEAD";
  const slug = projectSlugForPath(url.pathname);
  const album = slug ? getRuntimeAlbumBySlug(slug, siteEnv) : undefined;

  if (url.hostname === pagesHost && isPageRequest && acceptsHtml) {
    const canonicalUrl = new URL(url);

    canonicalUrl.hostname = canonicalHost;
    canonicalUrl.protocol = "https:";
    return context.redirect(canonicalUrl.toString(), 308);
  }

  if (
    !isPageRequest ||
    url.search.length > 0 ||
    request.headers.has("Authorization") ||
    isRestrictedAlbum(album)
  ) {
    cache.set(false);
  } else if (acceptsHtml) {
    cache.set(isPublicPagePath(url.pathname, slug, album) ? publicPageCache : false);
  }

  return responseForBrowser(await next(), album);
});
