import type { APIRoute } from "astro";
import { getAlbumPasswordHash, getRuntimeAlbumBySlug } from "@shared/albums/config";
import { readRequestBody } from "../../../../lib/request-body";
import { siteEnv } from "../../../../lib/cloudflare-env";
import { createAlbumSessionCookie, verifyPasswordHash } from "@shared/auth/album-session";

const safeRedirectPath = (value: FormDataEntryValue | null, slug: string) => {
  if (typeof value !== "string") {
    return undefined;
  }

  let redirectUrl: URL;

  try {
    redirectUrl = new URL(value, "https://pbio.xyz");
  } catch {
    return undefined;
  }

  if (redirectUrl.origin !== "https://pbio.xyz" || redirectUrl.pathname !== `/project/${slug}`) {
    return undefined;
  }

  return `${redirectUrl.pathname}${redirectUrl.search}`;
};

const redirectResponse = (
  request: Request,
  redirectTo: string,
  status: 303,
  headers?: HeadersInit,
) =>
  new Response(null, {
    status,
    headers: {
      ...headers,
      Location: new URL(redirectTo, request.url).toString(),
    },
  });

const isAuthAttemptAllowed = async (request: Request, slug: string) => {
  const limiter = siteEnv.ALBUM_AUTH_RATE_LIMIT;

  if (!limiter) {
    console.error("Album auth rate limiter binding is missing");
    return false;
  }

  const clientIp = request.headers.get("CF-Connecting-IP") ?? "unknown";

  try {
    const { success } = await limiter.limit({ key: `${slug}:${clientIp}` });
    return success;
  } catch {
    console.error("Album auth rate limiter failed");
    return false;
  }
};

const parseAuthRequest = async (request: Request, bytes: Uint8Array<ArrayBuffer>, slug: string) => {
  const contentType = request.headers.get("Content-Type") ?? "";
  const payload = new Response(bytes, { headers: { "Content-Type": contentType } });

  if (contentType.split(";", 1)[0].trim().toLowerCase() === "application/json") {
    const body = (await payload.json().catch(() => undefined)) as
      | { password?: unknown }
      | undefined;
    return {
      password: typeof body?.password === "string" ? body.password : undefined,
      redirectTo: undefined,
    };
  }

  const form = await payload.formData().catch(() => undefined);
  const password = form?.get("password");

  return {
    password: typeof password === "string" ? password : undefined,
    redirectTo: safeRedirectPath(form?.get("redirectTo") ?? null, slug),
  };
};

export const POST: APIRoute = async ({ params, request }) => {
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) {
    return new Response("Forbidden", {
      status: 403,
      headers: { "Cache-Control": "private, no-store" },
    });
  }

  const album = getRuntimeAlbumBySlug(params.slug ?? "", siteEnv);
  const passwordHash = album && getAlbumPasswordHash(album, siteEnv);

  if (!album || !passwordHash) {
    return new Response("Not found", { status: 404 });
  }

  if (!(await isAuthAttemptAllowed(request, album.slug))) {
    return new Response("Too many password attempts. Try again in a minute.", {
      status: 429,
      headers: {
        "Cache-Control": "private, no-store",
        "Retry-After": "60",
      },
    });
  }

  const body = await readRequestBody(request, 4_096).catch(() => new Uint8Array());
  if (!body) {
    return new Response("Request is too large", {
      status: 413,
      headers: { "Cache-Control": "private, no-store" },
    });
  }

  const { password, redirectTo } = await parseAuthRequest(request, body, album.slug);

  if (!password || password.length > 1_024 || !(await verifyPasswordHash(password, passwordHash))) {
    if (redirectTo) {
      const failedUrl = new URL(redirectTo, request.url);
      failedUrl.searchParams.set("auth", "failed");
      return redirectResponse(request, failedUrl.toString(), 303, {
        "Cache-Control": "private, no-store",
      });
    }

    return new Response("Forbidden", {
      status: 403,
      headers: {
        "Cache-Control": "private, no-store",
      },
    });
  }

  let sessionCookie: string;

  try {
    sessionCookie = await createAlbumSessionCookie(album.slug, passwordHash, siteEnv);
  } catch {
    console.error("Album auth session cookie creation failed");

    return new Response("Album authentication is temporarily unavailable.", {
      status: 503,
      headers: {
        "Cache-Control": "private, no-store",
      },
    });
  }

  if (redirectTo) {
    return redirectResponse(request, redirectTo, 303, {
      "Cache-Control": "private, no-store",
      "Set-Cookie": sessionCookie,
    });
  }

  return new Response(null, {
    status: 204,
    headers: {
      "Cache-Control": "private, no-store",
      "Set-Cookie": sessionCookie,
    },
  });
};

export const GET: APIRoute = async ({ params, request }) => {
  const slug = params.slug ?? "";

  return redirectResponse(request, `/project/${slug}`, 303, {
    "Cache-Control": "private, no-store",
  });
};
