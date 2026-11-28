const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const projectName = process.env.CLOUDFLARE_PAGES_PROJECT ?? "pbio-xyz";
const apex = process.env.PRODUCTION_APEX ?? "pbio.xyz";
const www = process.env.PRODUCTION_WWW ?? `www.${apex}`;
const pagesHost = process.env.PRODUCTION_PAGES_HOST ?? "pbio-xyz.pages.dev";
const apiToken = process.env.CLOUDFLARE_API_TOKEN;
const apply = process.argv.includes("--apply");
const skipPagesDomainCheck = process.argv.includes("--skip-pages-domain-check");

if (!apiToken) {
  throw new Error("CLOUDFLARE_API_TOKEN is required. Use a token with Zone:Read and DNS:Edit.");
}

if (!skipPagesDomainCheck && !accountId) {
  throw new Error("CLOUDFLARE_ACCOUNT_ID is required to verify the Pages domains.");
}

const cloudflareApi = async (path, init = {}) => {
  const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
  const body = await response.json();

  if (!response.ok || !body.success) {
    const messages = body.errors?.map((error) => `${error.code}: ${error.message}`).join("; ");
    throw new Error(`${init.method ?? "GET"} ${path} failed: ${messages ?? response.status}`);
  }

  return body.result;
};

const getZoneId = async () => {
  if (process.env.CLOUDFLARE_ZONE_ID) {
    return process.env.CLOUDFLARE_ZONE_ID;
  }

  const zones = await cloudflareApi(`/zones?name=${encodeURIComponent(apex)}`);
  const zone = zones.find((candidate) => candidate.name === apex);

  if (!zone) {
    throw new Error(`Could not find Cloudflare zone for ${apex}`);
  }

  return zone.id;
};

const checkPagesDomains = async () => {
  if (skipPagesDomainCheck) {
    return { checked: false, reason: "skipped" };
  }

  const domains = await cloudflareApi(
    `/accounts/${accountId}/pages/projects/${projectName}/domains`,
  );
  const names = new Set(domains.map((domain) => domain.name));
  const missing = [apex, www].filter((name) => !names.has(name));

  if (missing.length > 0) {
    throw new Error(
      `Pages custom domain association is missing for ${missing.join(", ")}. Add it in Pages first.`,
    );
  }

  return {
    checked: true,
    domains: domains
      .filter((domain) => domain.name === apex || domain.name === www)
      .map((domain) => ({
        name: domain.name,
        status: domain.status,
        verificationStatus: domain.verification_data?.status,
        verificationError: domain.verification_data?.error_message,
      })),
  };
};

const listRecords = async (zoneId, name) =>
  cloudflareApi(`/zones/${zoneId}/dns_records?name=${encodeURIComponent(name)}&per_page=100`);

const deleteRecord = async (zoneId, record) =>
  cloudflareApi(`/zones/${zoneId}/dns_records/${record.id}`, {
    method: "DELETE",
  });

const createPagesCname = async (zoneId, name) =>
  cloudflareApi(`/zones/${zoneId}/dns_records`, {
    method: "POST",
    body: JSON.stringify({
      content: pagesHost,
      name,
      proxied: true,
      ttl: 1,
      type: "CNAME",
    }),
  });

const pagesCnameRecord = (record) =>
  record.type === "CNAME" &&
  record.content.toLowerCase().replace(/\.$/, "") === pagesHost.toLowerCase();

const mutableWebRecord = (record) => ["A", "AAAA", "CNAME"].includes(record.type);

const planHost = async (zoneId, name) => {
  const records = await listRecords(zoneId, name);
  const pagesCnames = records.filter(pagesCnameRecord);
  const recordsToDelete = records.filter(
    (record) => mutableWebRecord(record) && !pagesCnameRecord(record),
  );
  const shouldCreate = pagesCnames.length === 0;

  return {
    createCname: shouldCreate,
    deleteRecords: recordsToDelete.map((record) => ({
      content: record.content,
      id: record.id,
      name: record.name,
      proxied: record.proxied,
      type: record.type,
    })),
    existingPagesCnames: pagesCnames.map((record) => ({
      content: record.content,
      id: record.id,
      name: record.name,
      proxied: record.proxied,
      type: record.type,
    })),
    name,
    preservedRecords: records
      .filter((record) => !mutableWebRecord(record))
      .map((record) => ({
        content: record.content,
        name: record.name,
        type: record.type,
      })),
  };
};

const applyHostPlan = async (zoneId, hostPlan) => {
  await Promise.all(hostPlan.deleteRecords.map((record) => deleteRecord(zoneId, record)));

  if (hostPlan.createCname) {
    await createPagesCname(zoneId, hostPlan.name);
  }
};

const zoneId = await getZoneId();
const pagesDomainCheck = await checkPagesDomains();
const plans = [await planHost(zoneId, apex), await planHost(zoneId, www)];

if (apply) {
  await Promise.all(plans.map((hostPlan) => applyHostPlan(zoneId, hostPlan)));
}

console.log(
  JSON.stringify(
    {
      apply,
      apex,
      pagesDomainCheck,
      pagesHost,
      plans,
      zoneId,
    },
    null,
    2,
  ),
);

if (!apply) {
  console.error(
    "Dry run only. Re-run with --apply to delete conflicting A/AAAA/CNAME records and create Pages CNAMEs.",
  );
}
