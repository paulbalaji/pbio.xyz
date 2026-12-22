import { resolveCname, resolveNs } from "node:dns/promises";
import { appendFile } from "node:fs/promises";

const apex = process.env.PRODUCTION_APEX ?? "pbio.xyz";
const www = process.env.PRODUCTION_WWW ?? `www.${apex}`;
const pagesHost = process.env.PRODUCTION_PAGES_HOST ?? "pbio-xyz.pages.dev";
const allowBotChallenge =
  process.env.GITHUB_ACTIONS === "true" && process.env.PRODUCTION_ALLOW_BOT_CHALLENGE === "1";
const isAllowedChallenge = (headers) =>
  allowBotChallenge && headers.status === 403 && headers.cfMitigated === "challenge";

const getHeaders = async (url) => {
  const response = await fetch(url, {
    method: "HEAD",
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  });

  return {
    cacheStatus: response.headers.get("cache-status"),
    cfCacheStatus: response.headers.get("cf-cache-status"),
    cfMitigated: response.headers.get("cf-mitigated"),
    cfRay: response.headers.get("cf-ray"),
    contentType: response.headers.get("content-type"),
    location: response.headers.get("location"),
    server: response.headers.get("server"),
    status: response.status,
    xNfRequestId: response.headers.get("x-nf-request-id"),
  };
};

const resolveCnameSafe = async (host) => {
  try {
    return await resolveCname(host);
  } catch (error) {
    if (error?.code === "ENODATA" || error?.code === "ENOTFOUND") {
      return [];
    }

    throw error;
  }
};

const normalized = (values) =>
  values
    .map((value) => value.toLowerCase().replace(/\.$/, ""))
    .toSorted((left, right) => left.localeCompare(right));

const [nsRecords, wwwCname, apexHeaders, wwwHeaders, pagesHeaders] = await Promise.all([
  resolveNs(apex),
  resolveCnameSafe(www),
  getHeaders(`https://${apex}/`),
  getHeaders(`https://${www}/`),
  getHeaders(`https://${pagesHost}/`),
]);

const failures = [];
// Check Access independently of the authenticated smoke tests. A bot challenge
// or a Worker's own 404 cannot establish that its Access policy is active.
await Promise.all(
  ["pbio-xyz-site", "pbio-xyz-images", "pbio-xyz-site-preview", "pbio-reconcile-albums"].map(
    async (name) => {
      const host = `${name}.pbio.workers.dev`;
      const response = await fetch(`https://${host}/?access-check=${Date.now()}`, {
        method: "HEAD",
        redirect: "manual",
        signal: AbortSignal.timeout(20_000),
      });
      const serviceOnly = name === "pbio-xyz-site" || name === "pbio-xyz-images";
      const protectedHost = serviceOnly
        ? response.status === 403 && response.headers.has("cf-access-aud")
        : response.status === 302 &&
          response.headers.get("location")?.split("?")[0] ===
            `https://pbio-xyz.cloudflareaccess.com/cdn-cgi/access/login/${host}`;
      if (!protectedHost)
        failures.push(`${host} did not enforce Cloudflare Access (${response.status})`);
    },
  ),
);

const cloudflareNameservers = normalized(nsRecords).filter((record) =>
  record.endsWith(".ns.cloudflare.com"),
);

if (cloudflareNameservers.length < 2) {
  failures.push(`${apex} nameservers are not Cloudflare nameservers`);
}

if (apexHeaders.xNfRequestId || apexHeaders.cacheStatus?.includes("Netlify")) {
  failures.push(`${apex} still serves Netlify headers`);
}

if (wwwHeaders.xNfRequestId || wwwHeaders.cacheStatus?.includes("Netlify")) {
  failures.push(`${www} still serves Netlify headers`);
}

const botChallenges = [
  ...(isAllowedChallenge(apexHeaders) ? [apex] : []),
  ...(isAllowedChallenge(wwwHeaders) ? [www] : []),
];

if (apexHeaders.status !== 200 && !isAllowedChallenge(apexHeaders)) {
  failures.push(`${apex} does not return 200 for the homepage`);
}

if (
  !isAllowedChallenge(wwwHeaders) &&
  (wwwHeaders.status !== 308 || wwwHeaders.location !== `https://${apex}/`)
) {
  failures.push(`${www} does not redirect to the canonical apex Worker`);
}

if (pagesHeaders.status !== 200 || pagesHeaders.server !== "cloudflare") {
  failures.push(`${pagesHost} is not serving the Pages deployment`);
}

if (wwwCname.length > 0 && !normalized(wwwCname).includes(pagesHost)) {
  failures.push(`${www} CNAME does not point at ${pagesHost}`);
}

const result = {
  apex,
  apexHeaders,
  botChallenges,
  publicDomainHttpVerified: botChallenges.length === 0 && failures.length === 0,
  failures,
  nameservers: normalized(nsRecords),
  ok: failures.length === 0,
  pagesHeaders,
  pagesHost,
  www,
  wwwCname: normalized(wwwCname),
  wwwHeaders,
};

console.log(JSON.stringify(result, null, 2));

if (botChallenges.length > 0) {
  const warning = `Public domain HTTP checks blocked by Cloudflare bot challenges: ${botChallenges.join(", ")}. Production Worker checks run separately; canonical HTTP behavior is unverified from this runner. Bot Fight Mode remains enabled.`;
  console.warn(`::warning::${warning}`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    await appendFile(process.env.GITHUB_STEP_SUMMARY, `${warning}\n`);
  }
  if (process.env.GITHUB_ENV) {
    await appendFile(process.env.GITHUB_ENV, "PUBLIC_DOMAIN_CHALLENGED=true\n");
  }
}

if (failures.length > 0) {
  process.exitCode = 1;
}
