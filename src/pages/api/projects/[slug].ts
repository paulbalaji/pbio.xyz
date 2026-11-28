import type { APIRoute } from "astro";
import { getAlbumBySlug } from "@config/albums";
import { getAlbumView } from "@shared/albums/model";
import { loadSiteProjects } from "@shared/site-config/runtime";
import { siteEnv } from "../../../lib/cloudflare-env";

export const GET: APIRoute = async ({ params }) => {
  const slug = params.slug ?? "";
  const projectData = await loadSiteProjects(siteEnv.PHOTO_BUCKET);
  const project = projectData.getProjectBySlug(slug);

  if (!project) {
    return new Response(JSON.stringify({ error: "Not found" }), {
      status: 404,
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Type": "application/json",
      },
    });
  }

  if (project.type !== "gallery") {
    return new Response(JSON.stringify(project), {
      headers: {
        "Cache-Control": "public, max-age=60, s-maxage=300",
        "Content-Type": "application/json",
      },
    });
  }

  const album = getAlbumBySlug(project.albumSlug);

  if (!album || album.visibility !== "public") {
    return new Response(JSON.stringify({ error: "Not found" }), {
      status: 404,
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Type": "application/json",
      },
    });
  }

  return new Response(JSON.stringify(await getAlbumView(album, siteEnv.PHOTO_BUCKET)), {
    headers: {
      "Cache-Control": "public, max-age=60, s-maxage=300",
      "Content-Type": "application/json",
    },
  });
};
