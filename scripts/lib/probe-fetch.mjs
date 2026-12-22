// Access protects only these hostnames. Never follow a redirect with service credentials.
const production = new Set([
  "https://pbio-xyz-site.pbio.workers.dev",
  "https://pbio-xyz-images.pbio.workers.dev",
]);

export const previewCookie = (origin, env = process.env) => {
  if (origin !== "https://pbio-xyz-site-preview.pbio.workers.dev") return;
  const value = env.PBIO_PREVIEW_JWT;
  if (!value) throw new Error("Sign in to Cloudflare Access and set PBIO_PREVIEW_JWT.");
  return { name: "CF_Authorization", value, url: origin, secure: true, httpOnly: true };
};

export const probeRequest = (url, init = {}, env = process.env) => {
  const { origin } = new URL(url);
  const cookie = previewCookie(origin, env);
  if (!cookie && !production.has(origin)) return new Request(url, init);

  const headers = new Headers(init.headers);
  if (cookie) {
    const existing = headers.get("Cookie");
    headers.set("Cookie", [existing, `${cookie.name}=${cookie.value}`].filter(Boolean).join("; "));
  } else {
    const { CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET } = env;
    if (!CF_ACCESS_CLIENT_ID || !CF_ACCESS_CLIENT_SECRET) {
      throw new Error("Missing Cloudflare Access service credentials for production probes.");
    }
    headers.set("CF-Access-Client-Id", CF_ACCESS_CLIENT_ID);
    headers.set("CF-Access-Client-Secret", CF_ACCESS_CLIENT_SECRET);
  }
  return new Request(url, { ...init, headers, redirect: "manual" });
};

export const probeFetch = (url, init) => fetch(probeRequest(url, init));
