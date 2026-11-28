import type { APIRoute } from "astro";
import { readRequestBody } from "../../lib/request-body";
import { siteEnv } from "../../lib/cloudflare-env";

export const prerender = false;

type VitalsPayload = {
  delta: number;
  id: string;
  metric: "CLS" | "INP" | "LCP";
  navigationType: string;
  rating: "good" | "needs-improvement" | "poor";
  route: string;
  value: number;
  viewport: "desktop" | "mobile" | "tablet";
};

const allowedMetrics = new Set(["CLS", "INP", "LCP"]);
const allowedRatings = new Set(["good", "needs-improvement", "poor"]);
const allowedViewports = new Set(["desktop", "mobile", "tablet"]);
const allowedRoutes = new Set(["/", "/about", "/project", "/projects", "/tracker"]);
const maxBodyLength = 2_048;

const isVitalsPayload = (value: unknown): value is VitalsPayload => {
  if (!value || typeof value !== "object") {
    return false;
  }

  const payload = value as Partial<VitalsPayload>;

  return (
    typeof payload.metric === "string" &&
    allowedMetrics.has(payload.metric) &&
    typeof payload.rating === "string" &&
    allowedRatings.has(payload.rating) &&
    typeof payload.viewport === "string" &&
    allowedViewports.has(payload.viewport) &&
    typeof payload.navigationType === "string" &&
    payload.navigationType.length <= 32 &&
    typeof payload.route === "string" &&
    payload.route.startsWith("/") &&
    payload.route.length <= 160 &&
    typeof payload.id === "string" &&
    payload.id.length <= 80 &&
    typeof payload.value === "number" &&
    Number.isFinite(payload.value) &&
    payload.value >= 0 &&
    typeof payload.delta === "number" &&
    Number.isFinite(payload.delta) &&
    payload.delta >= 0
  );
};

const noStoreResponse = (status: number) =>
  new Response(null, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
    },
  });

export const POST: APIRoute = async ({ request }) => {
  let payload: unknown;

  try {
    const body = await readRequestBody(request, maxBodyLength);
    if (!body) {
      return noStoreResponse(413);
    }
    payload = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return noStoreResponse(400);
  }

  if (!isVitalsPayload(payload)) {
    return noStoreResponse(400);
  }

  const route = payload.route.startsWith("/project/") ? "/project" : payload.route;

  if (!allowedRoutes.has(route)) {
    return noStoreResponse(400);
  }

  siteEnv.WEB_VITALS?.writeDataPoint({
    indexes: [route],
    blobs: [payload.metric, payload.rating, payload.navigationType, payload.viewport, payload.id],
    doubles: [payload.value, payload.delta],
  });

  return noStoreResponse(204);
};

export const ALL: APIRoute = () => noStoreResponse(405);
