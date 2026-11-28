import { appendFile, readFile, writeFile } from "node:fs/promises";

// Manual/scheduled refresh of the committed TVmaze season snapshot, config/tracker/seasons.json.
// The site build only reads (and validates, in config/tracker/seasons.ts) that file; it never
// calls this script or the network.
//
// Public provider metadata only: never change Paul's completions, ratings, progress or repeat
// counts. Per show, `tvmaze`, `season` and `overrides` are hand-authored and kept as saved; shows
// with `tvmaze: null` are kept verbatim. Everything else is rewritten from TVmaze. The only
// tracker-data read is `--add` checking that its id is a TV entry in config/tracker/entries.json.
// TVmaze docs/rate limits/license: https://www.tvmaze.com/api
//
// Usage:
//   pnpm tracker:seasons:refresh
//   pnpm tracker:seasons:refresh -- --add <entryId>=<tvmazeShowId>[:<seasonNumber>]
//
// A plain run refreshes every show with a TVmaze id. `--add` fetches only the added show(s) and
// keeps every existing entry as saved.
//
// Failures never discard saved data: failed shows keep their snapshot entry and a warning is
// printed. Network failures (DNS/connect/timeout, exhausted 429/5xx retries, bad JSON) are
// counted apart from data failures (non-retryable HTTP errors such as 404, identity mismatches,
// unusable catalogues) and reported to the scheduled workflow through $GITHUB_OUTPUT. Only a
// requested --add that cannot be fetched exits non-zero locally.

const snapshotUrl = new URL("../config/tracker/seasons.json", import.meta.url);
const entriesUrl = new URL("../config/tracker/entries.json", import.meta.url);
const userAgent = "pbio.xyz-season-catalog/1.0 (+https://pbio.xyz)";
// TVmaze allows at least 20 calls / 10 seconds per IP; space successful calls below that.
const requestSpacingMs = 550;
const requestTimeoutMs = 10_000;
const maxAttempts = 3;
const maxConsecutiveFailures = 3;
const overallBudgetMs = 5 * 60_000;
const deadline = Date.now() + overallBudgetMs;
// Same slug rule as config/tracker/schema.ts.
const entryIdPattern = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const additions = [];
const argv = process.argv.slice(2).filter((arg) => arg !== "--");
for (let index = 0; index < argv.length; index += 1) {
  const arg = argv[index];
  const value = arg === "--add" ? argv[++index] : arg.startsWith("--add=") ? arg.slice(6) : null;
  if (value === null) throw new Error(`Unknown argument: ${arg}`);
  const match = value?.match(/^([^=]+)=([1-9]\d*)(?::([1-9]\d*))?$/);
  if (!match || !entryIdPattern.test(match[1])) {
    throw new Error(
      `--add expects <entryId>=<tvmazeShowId>[:<seasonNumber>] with a lowercase slug id and positive numbers, got ${value}`,
    );
  }
  if (additions.some((addition) => addition.id === match[1])) {
    throw new Error(`--add ${match[1]}: given more than once.`);
  }
  additions.push({
    id: match[1],
    tvmaze: Number(match[2]),
    ...(match[3] ? { season: Number(match[3]) } : {}),
  });
}

if (additions.length > 0) {
  const entries = JSON.parse(await readFile(entriesUrl, "utf8"));
  const tvIds = new Set(entries.filter((entry) => entry.kind === "tv").map((entry) => entry.id));
  for (const { id } of additions) {
    if (!tvIds.has(id)) {
      throw new Error(`--add ${id}: no TV entry with that id in config/tracker/entries.json.`);
    }
  }
}

const current = await readFile(snapshotUrl, "utf8");
const previous = JSON.parse(current);

// Shows without a TVmaze id (e.g. Amazon-only revivals) are curated by hand and kept.
const refreshable = Object.entries(previous)
  .filter(([, saved]) => Number.isInteger(saved.tvmaze))
  .map(([id, saved]) => ({ id, tvmaze: saved.tvmaze, season: saved.season, saved }));
// With --add, only the new show(s) are fetched; existing entries are kept as saved.
const targets = additions.length > 0 ? [] : [...refreshable];
for (const addition of additions) {
  if (previous[addition.id]) throw new Error(`${addition.id}: already in the season snapshot.`);
  targets.push({ ...addition, added: true });
}

// Entries can share a TVmaze series only when selecting distinct seasons (e.g. Power Rangers
// incarnations each keep their own Season 1). Checked across the whole snapshot, so an --add
// cannot collide with an existing identity.
const identities = [...refreshable, ...targets.filter((target) => target.added)].map(
  ({ tvmaze, season }) => `${tvmaze}:${season ?? "all"}`,
);
if (new Set(identities).size !== identities.length) {
  throw new Error("TVmaze show/season identities must be unique; check the snapshot tvmaze ids.");
}

const validDate = (value) =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;
const statuses = new Set(["Running", "Ended", "To Be Determined", "In Development"]);

// Only fields the site reads are stored: per-season names and end dates are not. Episode counts
// (TVmaze `episodeOrder`, when known) weight TV rating averages.
const normalize = (show, target) => {
  let rows = show["_embedded"]?.seasons;
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error(`${target.id}: provider returned no season catalogue.`);
  }
  let lifecycle;
  if (target.season) {
    const selected = rows.find((row) => row.number === target.season);
    if (!selected) throw new Error(`${target.id}: provider season identity missing.`);
    rows = [{ ...selected, number: 1 }];
    const premieredOn = validDate(selected.premiereDate);
    const endedOn = validDate(selected.endDate);
    lifecycle = { premieredOn, endedOn, status: endedOn ? "Ended" : undefined };
  } else {
    lifecycle = {
      premieredOn: validDate(show.premiered),
      endedOn: validDate(show.ended),
      status: statuses.has(show.status) ? show.status : undefined,
    };
  }
  // Specials (season 0) never render.
  const seasons = rows
    .filter((row) => row.number !== 0)
    .map((row) => {
      if (!Number.isInteger(row.number) || row.number < 0) {
        throw new Error(`${target.id}: invalid season number.`);
      }
      const episodes =
        Number.isInteger(row.episodeOrder) && row.episodeOrder > 0 ? row.episodeOrder : undefined;
      return { number: row.number, premieredOn: validDate(row.premiereDate), episodes };
    })
    .toSorted((left, right) => left.number - right.number);
  if (seasons.length === 0) throw new Error(`${target.id}: provider returned only specials.`);
  if (new Set(seasons.map((season) => season.number)).size !== seasons.length) {
    throw new Error(`${target.id}: duplicate season numbers.`);
  }
  const pageUrl = new RegExp(`^https://www\\.tvmaze\\.com/shows/${target.tvmaze}(/[a-z0-9-]+)?$`);
  // Keep the saved page link unless the hand-authored id changed under it.
  const url =
    [target.saved?.url, show.url].find((candidate) => pageUrl.test(candidate)) ??
    `https://www.tvmaze.com/shows/${target.tvmaze}`;
  return { ...lifecycle, url, seasons };
};

// Stable key order; undefined fields are dropped by JSON.stringify.
const entry = (hand, generated) => ({
  tvmaze: hand.tvmaze,
  season: hand.season,
  overrides: hand.overrides,
  source: hand.source,
  url: generated.url,
  premieredOn: generated.premieredOn,
  endedOn: generated.endedOn,
  status: generated.status,
  seasons: generated.seasons.map(({ number, premieredOn, episodes }) => ({
    number,
    premieredOn,
    episodes,
  })),
});

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let nextRequestAt = 0;

// Returns { show } on success or { failure, network } where `network` marks outage-like failures
// (DNS/connect/timeout, exhausted 429/5xx retries) that count towards the early bail-out.
const requestShow = async (showId) => {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    // eslint-disable-next-line no-await-in-loop
    await wait(Math.max(0, nextRequestAt - Date.now()));
    const budget = deadline - Date.now();
    if (budget < 1000) return { failure: "refresh time budget exhausted", network: true };
    let response;
    try {
      // eslint-disable-next-line no-await-in-loop
      response = await fetch(`https://api.tvmaze.com/shows/${showId}?embed=seasons`, {
        headers: { "User-Agent": userAgent, Accept: "application/json" },
        signal: AbortSignal.timeout(Math.min(requestTimeoutMs, budget)),
      });
    } catch (error) {
      // No spacing after a failed connection: nothing reached TVmaze's rate limiter.
      return { failure: error.cause?.code ?? error.name ?? String(error), network: true };
    }
    if (response.status === 429 || response.status >= 500) {
      // eslint-disable-next-line no-await-in-loop
      await response.body?.cancel();
      const retryAfter = Number(response.headers.get("retry-after"));
      const backoffMs =
        Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2000 * attempt;
      nextRequestAt = Date.now() + Math.min(backoffMs, 15_000);
      if (attempt === maxAttempts) return { failure: `HTTP ${response.status}`, network: true };
      continue;
    }
    nextRequestAt = Date.now() + requestSpacingMs;
    if (!response.ok) {
      // eslint-disable-next-line no-await-in-loop
      await response.body?.cancel();
      return { failure: `HTTP ${response.status}`, network: false };
    }
    try {
      // eslint-disable-next-line no-await-in-loop
      return { show: await response.json() };
    } catch (error) {
      return { failure: `invalid JSON (${error.message})`, network: true };
    }
  }
  return { failure: "unavailable", network: true };
};

const providerShows = new Map();
const failures = [];
let networkFailures = 0;
let dataFailures = 0;
let consecutiveFailures = 0;
let bailed = false;

const results = new Map();
for (const target of targets) {
  if (bailed) break;
  let show = providerShows.get(target.tvmaze);
  if (!show) {
    // eslint-disable-next-line no-await-in-loop
    const result = await requestShow(target.tvmaze);
    if (result.failure) {
      const kind = result.network ? "network" : "data";
      failures.push(`${kind}: ${target.id}: TVmaze show ${target.tvmaze} ${result.failure}`);
      if (result.network) networkFailures += 1;
      else dataFailures += 1;
      consecutiveFailures = result.network ? consecutiveFailures + 1 : 0;
      if (consecutiveFailures >= maxConsecutiveFailures) {
        bailed = true;
        console.warn(`warning: stopped after ${consecutiveFailures} consecutive TVmaze failures.`);
      }
      continue;
    }
    consecutiveFailures = 0;
    show = result.show;
    providerShows.set(target.tvmaze, show);
  }
  try {
    if (show.id !== target.tvmaze)
      throw new Error(`${target.id}: provider show identity mismatch.`);
    results.set(target.id, normalize(show, target));
  } catch (error) {
    failures.push(`data: ${error.message}`);
    dataFailures += 1;
  }
}

// Failed refreshes and hand-curated shows keep their saved entry.
const catalog = { ...previous };
for (const addition of additions) {
  if (results.has(addition.id)) catalog[addition.id] = entry(addition, results.get(addition.id));
}
for (const { id } of refreshable) {
  if (results.has(id)) catalog[id] = entry(previous[id], results.get(id));
}
const failedAdditions = additions.filter(({ id }) => !results.has(id)).map(({ id }) => id);
const sorted = Object.fromEntries(
  Object.keys(catalog)
    .toSorted()
    .map((id) => [id, catalog[id]]),
);

const next = `${JSON.stringify(sorted, null, 2)}\n`;
const changed = next !== current;
if (changed) await writeFile(snapshotUrl, next);

for (const failure of failures) console.warn(`warning: ${failure}`);
// The scheduled workflow fails on data failures and, after an outage (network failures or an
// early bail-out), leaves any pending refresh PR untouched.
if (process.env.GITHUB_OUTPUT) {
  await appendFile(
    process.env.GITHUB_OUTPUT,
    `failures=${failures.length}\nnetwork_failures=${networkFailures}\ndata_failures=${dataFailures}\nbailed=${bailed}\n`,
  );
}
if (failedAdditions.length > 0) {
  console.error(`Could not add: ${failedAdditions.join(", ")}`);
  process.exitCode = 1;
}
console.log(
  JSON.stringify(
    {
      shows: Object.keys(sorted).length,
      refreshed: results.size,
      kept: Object.keys(sorted).length - results.size,
      networkFailures,
      dataFailures,
      bailed,
      changed,
    },
    null,
    2,
  ),
);
