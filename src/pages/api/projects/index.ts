import type { APIRoute } from "astro";
import { loadSiteProjects } from "@shared/site-config/runtime";
import { siteEnv } from "../../../lib/cloudflare-env";

export const GET: APIRoute = async () => {
  const siteProjects = await loadSiteProjects(siteEnv.PHOTO_BUCKET);

  return new Response(JSON.stringify(siteProjects.listedWorkProjects), {
    headers: {
      "Cache-Control": "public, max-age=60, s-maxage=300",
      "Content-Type": "application/json",
    },
  });
};
