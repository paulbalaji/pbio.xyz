import type { APIRoute } from "astro";
import { getAlbumBySlug } from "@config/albums";
import { getAlbumView } from "@shared/albums/model";
import { loadSiteProjects } from "@shared/site-config/runtime";
import { siteEnv } from "../../../lib/cloudflare-env";

export const GET: APIRoute = async ({ params }) => {
  const slug = params.slug ?? "";
  const bucket = siteEnv.PHOTO_BUCKET;
  const album = getAlbumBySlug(slug);
  const headers = { "Cache-Control": "public, max-age=60, s-maxage=300" };

  // Gallery responses use the manifest and committed album config only.
  if (album) {
    if (album.visibility === "public") {
      return Response.json(await getAlbumView(album, siteEnv), { headers });
    }
  } else {
    const projects = await loadSiteProjects(bucket);
    const project = projects.getProjectBySlug(slug);
    if (project && project.type !== "gallery") {
      return Response.json(project, { headers });
    }
  }

  return Response.json(
    { error: "Not found" },
    { status: 404, headers: { "Cache-Control": "private, no-store" } },
  );
};
