// Canonical, public-only Tracker data. Edit entries.json / favourites.json by hand;
// this module validates them at build time (and in `pnpm tracker:test`).
// Private provider evidence (profiles, gamertags, CSV exports, episode data) never belongs here.

export const trackerKinds = ["film", "tv", "game"] as const;
export type TrackerKind = (typeof trackerKinds)[number];

export const trackerViewingStatuses = ["completed", "played", "in-progress"] as const;
export type TrackerViewingStatus = (typeof trackerViewingStatuses)[number];

// "rewatching" = completed before and currently being watched again.
export const trackerSeasonStatuses = ["completed", "in-progress", "rewatching"] as const;
export type TrackerSeasonStatus = (typeof trackerSeasonStatuses)[number];

export const trackerCompletions = [
  "Finished",
  "Main story",
  "100%",
  "100% achievements",
  "Provider completion",
] as const;
export type TrackerCompletion = (typeof trackerCompletions)[number];

export type TrackerSource = { name: "Letterboxd" | "TrueAchievements" | "Apple TV"; url: string };

// Public title pages only: never profile, diary, gamertag or viewing-activity URLs.
const publicSourcePatterns: Record<TrackerSource["name"], RegExp> = {
  Letterboxd: /^https:\/\/letterboxd\.com\/film\/[a-z0-9-]+\/$/,
  TrueAchievements: /^https:\/\/www\.trueachievements\.com\/game\/[A-Za-z0-9-]+$/,
  "Apple TV": /^https:\/\/tv\.apple\.com\/[a-z]{2}\/(movie|show)\/[a-z0-9-]+\/umc\.[a-z0-9.]+$/,
};

/** One film watch or game playthrough. */
export type TrackerViewing = {
  status: TrackerViewingStatus;
  /** Finish date for a completed record; latest activity otherwise (required for in-progress). */
  on?: string;
  rating?: number;
  completion?: TrackerCompletion;
};

/** One TV season (or labelled chapter/part). */
export type TrackerSeason = {
  number: number;
  label?: string;
  /** A one-off special (e.g. The Grand Tour's films), shown as "Special" and counted apart from seasons. */
  special?: true;
  status: TrackerSeasonStatus;
  rating?: number;
  /** Finish date for a completed season; latest activity for in-progress/rewatching (required there). */
  on?: string;
};

export type TrackerEntry = {
  id: string;
  kind: TrackerKind;
  title: string;
  year?: number;
  /** Films and games. */
  viewings?: TrackerViewing[];
  /** TV only. Unlisted catalogue seasons are unwatched. */
  seasons?: TrackerSeason[];
  /** Latest activity not carried by a record's `on` (e.g. undated records); dates the entry too. */
  lastActivityOn?: string;
  sources?: TrackerSource[];
};

export type TrackerFavourites = { deckSize: number; ids: string[] };

export type TrackerCollection = { entries: TrackerEntry[]; favourites: TrackerFavourites };

type Json = Record<string, unknown>;

const fail = (path: string, message: string): never => {
  throw new Error(`Tracker data: ${path}: ${message}`);
};

const object = (value: unknown, path: string, keys: readonly string[]): Json => {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return fail(path, "expected an object");
  for (const key of Object.keys(value)) if (!keys.includes(key)) fail(path, `unknown key "${key}"`);
  return value as Json;
};

const optional = <T>(
  record: Json,
  key: string,
  path: string,
  check: (value: unknown, path: string) => T,
): T | undefined => (record[key] === undefined ? undefined : check(record[key], `${path}.${key}`));

const string = (value: unknown, path: string) =>
  typeof value === "string" && value.trim() === value && value.length > 0
    ? value
    : fail(path, "expected a non-empty trimmed string");

const oneOf =
  <T extends string>(values: readonly T[]) =>
  (value: unknown, path: string): T =>
    values.includes(value as T) ? (value as T) : fail(path, `expected one of ${values.join(", ")}`);

export const isTrackerDate = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const date = (value: unknown, path: string) =>
  isTrackerDate(value) ? value : fail(path, "expected a real YYYY-MM-DD date");

const rating = (value: unknown, path: string) =>
  typeof value === "number" && value >= 1 && value <= 10 && Number.isInteger(value * 2)
    ? value
    : fail(path, "expected a rating from 1 to 10 in 0.5 steps");

const positiveInteger = (value: unknown, path: string) =>
  Number.isInteger(value) && (value as number) > 0
    ? (value as number)
    : fail(path, "expected a positive integer");

const year = (value: unknown, path: string) =>
  Number.isInteger(value) && (value as number) >= 1900 && (value as number) <= 2100
    ? (value as number)
    : fail(path, "expected a four-digit year");

const array = (value: unknown, path: string) =>
  Array.isArray(value) && value.length > 0 ? value : fail(path, "expected a non-empty array");

const parseSource = (value: unknown, path: string): TrackerSource => {
  const record = object(value, path, ["name", "url"]);
  const name = oneOf(Object.keys(publicSourcePatterns) as TrackerSource["name"][])(
    record.name,
    `${path}.name`,
  );
  const url = string(record.url, `${path}.url`);
  if (!publicSourcePatterns[name].test(url)) fail(`${path}.url`, "expected a public title page");
  return { name, url };
};

const parseViewing = (value: unknown, path: string, kind: TrackerKind): TrackerViewing => {
  const record = object(value, path, ["status", "on", "rating", "completion"]);
  const status = oneOf(kind === "film" ? (["completed"] as const) : trackerViewingStatuses)(
    record.status,
    `${path}.status`,
  );
  const viewing: TrackerViewing = {
    status,
    on: optional(record, "on", path, date),
    rating: optional(record, "rating", path, rating),
    completion: optional(record, "completion", path, oneOf(trackerCompletions)),
  };
  if (status === "in-progress") {
    if (viewing.rating !== undefined) fail(path, "an in-progress record has no rating");
    if (!viewing.on) fail(path, "an in-progress record needs an on date");
  }
  return strip(viewing);
};

const parseSeason = (value: unknown, path: string): TrackerSeason => {
  const record = object(value, path, ["number", "label", "special", "status", "rating", "on"]);
  if (record.special !== undefined && record.special !== true)
    fail(`${path}.special`, "expected true when present");
  const season: TrackerSeason = {
    number: positiveInteger(record.number, `${path}.number`),
    label: optional(record, "label", path, string),
    special: record.special === true ? true : undefined,
    status: oneOf(trackerSeasonStatuses)(record.status, `${path}.status`),
    rating: optional(record, "rating", path, rating),
    on: optional(record, "on", path, date),
  };
  if (season.special && !season.label) fail(path, "a special needs a label");
  if (season.status === "in-progress" && season.rating !== undefined)
    fail(path, "an in-progress season has no rating");
  if (season.status !== "completed" && !season.on)
    fail(path, `a ${season.status} season needs an on date`);
  return strip(season);
};

const strip = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T;

const parseEntry = (value: unknown, path: string): TrackerEntry => {
  const record = object(value, path, [
    "id",
    "kind",
    "title",
    "year",
    "viewings",
    "seasons",
    "lastActivityOn",
    "sources",
  ]);
  const id = string(record.id, `${path}.id`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) fail(`${path}.id`, "expected a lowercase slug");
  path = `${path} (${id})`;
  const kind = oneOf(trackerKinds)(record.kind, `${path}.kind`);
  const entry: TrackerEntry = {
    id,
    kind,
    title: string(record.title, `${path}.title`),
    year: optional(record, "year", path, year),
    lastActivityOn: optional(record, "lastActivityOn", path, date),
    sources: optional(record, "sources", path, (item, itemPath) =>
      array(item, itemPath).map((source, index) => parseSource(source, `${itemPath}[${index}]`)),
    ),
  };
  if (kind === "tv") {
    if (record.viewings !== undefined) fail(path, "TV entries record seasons, not viewings");
    const seasons = array(record.seasons, `${path}.seasons`).map((season, index) =>
      parseSeason(season, `${path}.seasons[${index}]`),
    );
    const numbers = seasons.map((season) => season.number);
    const duplicate = numbers.find((number, index) => numbers.indexOf(number) !== index);
    if (duplicate !== undefined) fail(`${path}.seasons`, `duplicate season ${duplicate}`);
    entry.seasons = seasons.toSorted((a, b) => a.number - b.number);
  } else {
    if (record.seasons !== undefined) fail(path, "only TV entries have seasons");
    entry.viewings = array(record.viewings, `${path}.viewings`).map((viewing, index) =>
      parseViewing(viewing, `${path}.viewings[${index}]`, kind),
    );
  }
  return strip(entry);
};

/** A favourite must have a finished record: a watch, playthrough, play or season. */
export const hasFinishedRecord = (entry: TrackerEntry) =>
  entry.kind === "tv"
    ? (entry.seasons ?? []).some((season) => season.status !== "in-progress")
    : (entry.viewings ?? []).some((viewing) => viewing.status !== "in-progress");

export const parseTrackerCollection = (
  entriesValue: unknown,
  favouritesValue: unknown,
): TrackerCollection => {
  if (!Array.isArray(entriesValue)) return fail("entries", "expected an array");
  const entries = entriesValue.map((entry, index) => parseEntry(entry, `entries[${index}]`));
  const byId = new Map<string, TrackerEntry>();
  for (const entry of entries) {
    if (byId.has(entry.id)) fail("entries", `duplicate id "${entry.id}"`);
    byId.set(entry.id, entry);
  }
  const record = object(favouritesValue, "favourites", ["deckSize", "ids"]);
  const deckSize = positiveInteger(record.deckSize, "favourites.deckSize");
  const ids = array(record.ids, "favourites.ids").map((id, index) =>
    string(id, `favourites.ids[${index}]`),
  );
  for (const id of ids) {
    const entry = byId.get(id);
    if (!entry) fail("favourites.ids", `unknown entry "${id}"`);
    else if (!hasFinishedRecord(entry)) fail("favourites.ids", `"${id}" has no finished record`);
    if (ids.indexOf(id) !== ids.lastIndexOf(id)) fail("favourites.ids", `duplicate "${id}"`);
  }
  if (deckSize > ids.length)
    fail("favourites.deckSize", `${deckSize} exceeds the ${ids.length} favourites`);
  return { entries, favourites: { deckSize, ids } };
};
