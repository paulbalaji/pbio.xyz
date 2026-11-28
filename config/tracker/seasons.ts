// Public TV season metadata keyed by tracker entry id. Season data from TVmaze, licensed
// CC BY-SA 4.0 (https://www.tvmaze.com/api); the Tracker page footnote carries the credit.
//
// seasons.json is refreshed by `pnpm tracker:seasons:refresh` (manual or the weekly workflow); the
// build only reads it. Hand-authored per show: `tvmaze` (show id, or null for shows TVmaze lacks,
// which then carry `source` and are kept verbatim), `season` (one season of a shared TVmaze series,
// renumbered as season 1) and `overrides` (lifecycle facts TVmaze gets wrong, plus `seasons`, a
// hand-written season list that replaces TVmaze's). Everything else is generated.
// Overrides and "upcoming" availability are applied here, at load, so hand edits need no refresh.
import snapshot from "./seasons.json" with { type: "json" };

export const showStatuses = ["Running", "Ended", "To Be Determined", "In Development"] as const;
export type ShowStatus = (typeof showStatuses)[number];

export type CatalogSeason = {
  number: number;
  premieredOn?: string;
  episodes?: number;
  availability?: "upcoming";
};

export type ShowSeasonCatalog = {
  source: { name: string; url: string };
  premieredOn?: string;
  endedOn?: string;
  status?: ShowStatus;
  seasons: CatalogSeason[];
};

type Lifecycle = { premieredOn?: string; endedOn?: string; status?: ShowStatus };
type Json = Record<string, unknown>;

const fail = (path: string, message: string): never => {
  throw new Error(`Tracker seasons: ${path}: ${message}`);
};

const object = (value: unknown, path: string, keys: readonly string[]): Json => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return fail(path, "expected an object");
  }
  for (const key of Object.keys(value)) if (!keys.includes(key)) fail(path, `unknown key ${key}`);
  return value as Json;
};

const positive = (value: unknown, path: string) =>
  Number.isInteger(value) && (value as number) > 0
    ? (value as number)
    : fail(path, "expected a positive integer");

const date = (value: unknown, path: string) => {
  if (value === undefined) return undefined;
  const parsed = typeof value === "string" ? new Date(`${value}T00:00:00Z`) : undefined;
  const valid =
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(parsed!.getTime()) &&
    parsed!.toISOString().startsWith(value);
  return valid ? (value as string) : fail(path, "expected a real YYYY-MM-DD date");
};

const parseLifecycle = (record: Json, path: string): Lifecycle => {
  const { premieredOn, endedOn, status } = record;
  if (status !== undefined && !showStatuses.includes(status as ShowStatus)) {
    fail(`${path}.status`, `expected one of ${showStatuses.join(", ")}`);
  }
  return {
    ...(premieredOn !== undefined && { premieredOn: date(premieredOn, `${path}.premieredOn`) }),
    ...(endedOn !== undefined && { endedOn: date(endedOn, `${path}.endedOn`) }),
    ...(status !== undefined && { status: status as ShowStatus }),
  };
};

const parseSeasons = (value: unknown, path: string) => {
  if (!Array.isArray(value) || value.length === 0) fail(path, "expected a non-empty array");
  let previous = 0;
  return (value as unknown[]).map((item, index): CatalogSeason => {
    const at = `${path}[${index}]`;
    const season = object(item, at, ["number", "premieredOn", "episodes"]);
    const number = positive(season.number, `${at}.number`);
    if (number <= previous) fail(`${at}.number`, "season numbers must be unique and ascending");
    previous = number;
    const parsed: CatalogSeason = { number };
    const premieredOn = date(season.premieredOn, `${at}.premieredOn`);
    if (premieredOn) parsed.premieredOn = premieredOn;
    if (season.episodes !== undefined)
      parsed.episodes = positive(season.episodes, `${at}.episodes`);
    return parsed;
  });
};

const parseShow = (path: string, value: unknown): ShowSeasonCatalog => {
  const lifecycleKeys = ["premieredOn", "endedOn", "status"];
  const show = object(value, path, [
    "tvmaze",
    "season",
    "overrides",
    "source",
    "url",
    ...lifecycleKeys,
    "seasons",
  ]);
  let source: ShowSeasonCatalog["source"];
  if (show.tvmaze === null) {
    // Shows TVmaze does not list: every field is hand-authored.
    if (show.season !== undefined || show.overrides !== undefined || show.url !== undefined) {
      fail(path, "a show without a TVmaze id takes source, lifecycle and seasons only");
    }
    const { name, url } = object(show.source, `${path}.source`, ["name", "url"]);
    if (typeof name !== "string" || !name || name === "TVmaze")
      fail(`${path}.source.name`, "expected a non-TVmaze provider");
    if (typeof url !== "string" || !url.startsWith("https://"))
      fail(`${path}.source.url`, "expected an https URL");
    source = { name: name as string, url: url as string };
  } else {
    const showId = positive(show.tvmaze, `${path}.tvmaze`);
    if (show.season !== undefined) positive(show.season, `${path}.season`);
    if (show.source !== undefined) fail(`${path}.source`, "TVmaze shows derive their source");
    const url = show.url;
    if (
      typeof url !== "string" ||
      !new RegExp(`^https://www\\.tvmaze\\.com/shows/${showId}(/[a-z0-9-]+)?$`).test(url)
    ) {
      fail(`${path}.url`, `expected the TVmaze page of show ${showId}`);
    }
    source = { name: "TVmaze", url: url as string };
  }

  let seasons: CatalogSeason[] = parseSeasons(show.seasons, `${path}.seasons`);
  let lifecycle = parseLifecycle(show, path);
  if (show.overrides !== undefined) {
    const overrides = object(show.overrides, `${path}.overrides`, [...lifecycleKeys, "seasons"]);
    if (overrides.seasons !== undefined) {
      seasons = parseSeasons(overrides.seasons, `${path}.overrides.seasons`);
    }
    lifecycle = { ...lifecycle, ...parseLifecycle(overrides, `${path}.overrides`) };
    // An overridden end closes the show: later or undated seasons belong to a revival.
    const endedOn = overrides.endedOn === undefined ? undefined : lifecycle.endedOn;
    seasons = seasons.filter(
      (season) => endedOn === undefined || (!!season.premieredOn && season.premieredOn <= endedOn),
    );
    if (seasons.length === 0) fail(`${path}.overrides`, "overrides leave no seasons");
  }

  // Undated seasons after the last dated one are announced but not scheduled.
  const latestDated = Math.max(
    0,
    ...seasons.filter((season) => season.premieredOn).map((season) => season.number),
  );
  for (const season of seasons) {
    if (!season.premieredOn && season.number > latestDated) season.availability = "upcoming";
  }
  return { source, ...lifecycle, seasons };
};

export const parseTrackerSeasons = (value: unknown): Record<string, ShowSeasonCatalog> => {
  const shows = object(value, "seasons.json", Object.keys(value ?? {}));
  const identities = new Set<string>();
  const catalog: Record<string, ShowSeasonCatalog> = {};
  for (const [id, show] of Object.entries(shows)) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) fail(id, "expected a lowercase slug entry id");
    catalog[id] = parseShow(id, show);
    const { tvmaze, season } = show as Json;
    if (tvmaze === null) continue;
    // Entries may share a TVmaze series only by selecting distinct seasons (Power Rangers).
    const identity = `${tvmaze}:${season ?? "all"}`;
    if (identities.has(identity)) fail(id, `TVmaze identity ${identity} is already used`);
    identities.add(identity);
  }
  return catalog;
};

/** Throws on invalid data, so a bad edit or refresh fails the build rather than shipping. */
export const trackerSeasonCatalog = parseTrackerSeasons(snapshot);
