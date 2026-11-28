// Build-time Tracker view model: status/season/rating helpers over the canonical data.
// Server-only (imports config); the browser gets the TrackerIsland produced here.
import { trackerSeasonCatalog, type CatalogSeason } from "@config/tracker/seasons";
import type {
  TrackerCollection,
  TrackerEntry,
  TrackerSeason,
  TrackerViewing,
} from "@config/tracker/schema";
import {
  kindLabel,
  type TrackerIsland,
  type TrackerIslandEntry,
  type TrackerIslandPoster,
  type TrackerIslandTile,
} from "./tracker-render";

export type TrackerContext = {
  /** Build date, YYYY-MM-DD: only decides whether a catalogue season has aired or is upcoming. */
  today: string;
  catalog?: typeof trackerSeasonCatalog;
};

export const todayIso = () => new Date().toISOString().slice(0, 10);

const latest = (dates: (string | undefined)[]) =>
  dates
    .filter((date): date is string => !!date)
    .toSorted()
    .at(-1);

const catalogFor = (entry: TrackerEntry, context?: TrackerContext) =>
  (context?.catalog ?? trackerSeasonCatalog)[entry.id];

export type DisplaySeason = Partial<CatalogSeason> & {
  number: number;
  record?: TrackerSeason;
};

export const displaySeasons = (entry: TrackerEntry, context: TrackerContext): DisplaySeason[] => {
  const seasons = new Map<number, DisplaySeason>(
    (catalogFor(entry, context)?.seasons ?? []).map((season) => [season.number, { ...season }]),
  );
  for (const record of entry.seasons ?? [])
    seasons.set(record.number, { ...seasons.get(record.number), number: record.number, record });
  return Array.from(seasons.values()).toSorted((a, b) => a.number - b.number);
};

export const isUpcomingSeason = (season: DisplaySeason, context: TrackerContext) =>
  !season.record &&
  (season.availability === "upcoming" ||
    (!!season.premieredOn && season.premieredOn > context.today));

export const airedSeasons = (entry: TrackerEntry, context: TrackerContext) =>
  displaySeasons(entry, context).filter(
    (season) =>
      !isUpcomingSeason(season, context) &&
      (!!season.record || (!!season.premieredOn && season.premieredOn <= context.today)),
  );

const isCompletedSeason = (season?: TrackerSeason) =>
  season?.status === "completed" || season?.status === "rewatching";

export type SeasonState = "Completed" | "In progress" | "Unwatched";

/** In progress means exactly what the data says: an in-progress or rewatching record. */
export const seasonState = (season: DisplaySeason): SeasonState =>
  !season.record ? "Unwatched" : season.record.status === "completed" ? "Completed" : "In progress";

export const inProgressSeasons = (entry: TrackerEntry) =>
  (entry.seasons ?? []).filter((season) => season.status !== "completed");

export const isInProgress = (entry: TrackerEntry) =>
  inProgressSeasons(entry).length > 0 ||
  (entry.viewings ?? []).some((viewing) => viewing.status === "in-progress");

// Weighted only when every rated record has a weight (TV: its season's catalogue episode count);
// otherwise, e.g. a rated season TVmaze has no episode count for, a plain mean.
const average = (records: { rating?: number; weight?: number }[]) => {
  const rated = records.filter((record) => record.rating !== undefined);
  const weighted = rated.every((record) => record.weight !== undefined);
  const weight = (record: { weight?: number }) => (weighted ? record.weight! : 1);
  const total = rated.reduce((sum, record) => sum + weight(record), 0);
  return total
    ? rated.reduce((sum, record) => sum + record.rating! * weight(record), 0) / total
    : undefined;
};

const isCompleted = (viewing: TrackerViewing) => viewing.status === "completed";

export const entrySummary = (entry: TrackerEntry, context?: TrackerContext) => {
  const seasons = (entry.seasons ?? []).filter(isCompletedSeason);
  const viewings = entry.viewings ?? [];
  const records: (TrackerViewing | TrackerSeason)[] = [...viewings, ...(entry.seasons ?? [])];
  const completed = entry.kind === "tv" ? seasons.length : viewings.filter(isCompleted).length;
  const played = viewings.filter((viewing) => viewing.status === "played").length;
  const episodes = (number: number) =>
    catalogFor(entry, context)?.seasons.find((season) => season.number === number)?.episodes;
  const settled: (TrackerViewing | TrackerSeason)[] =
    entry.kind === "tv" ? seasons : viewings.filter((viewing) => viewing.status !== "in-progress");
  return {
    completed,
    played,
    seasons: seasons.length,
    rating: average(
      entry.kind === "tv"
        ? seasons.map(({ number, rating }) => ({ rating, weight: episodes(number) }))
        : settled,
    ),
    /** Latest date on a finished/rewatching record, shown as "Last viewed/played …". */
    lastDate: latest([...settled.map((record) => record.on), entry.lastActivityOn]),
    /** Latest date on any record (in-progress included), for sorting. */
    sortDate: latest([...records.map((record) => record.on), entry.lastActivityOn]),
  };
};

type EntrySummary = ReturnType<typeof entrySummary>;

/** In progress first (including rewatches), then latest activity, title and id. */
export const compareTrackerEntries = (
  first: { entry: TrackerEntry; summary: EntrySummary },
  second: { entry: TrackerEntry; summary: EntrySummary },
) =>
  Number(isInProgress(second.entry)) - Number(isInProgress(first.entry)) ||
  (second.summary.sortDate ?? "").localeCompare(first.summary.sortDate ?? "") ||
  first.entry.title.localeCompare(second.entry.title) ||
  first.entry.id.localeCompare(second.entry.id);

export const yearLabel = (entry: TrackerEntry, context: TrackerContext): string | undefined => {
  if (entry.kind !== "tv") return entry.year?.toString();
  const catalogue = catalogFor(entry, context);
  const start = catalogue?.premieredOn?.slice(0, 4) ?? entry.year?.toString();
  if (!start) return undefined;
  const end = catalogue?.endedOn?.slice(0, 4);
  if (catalogue?.status === "Ended" && end) return start === end ? start : `${start}–${end}`;
  return catalogue?.status === "Running" ? `${start}–present` : start;
};

export const historyLabel = (entry: TrackerEntry, context: TrackerContext) => {
  const { seasons, completed, played } = entrySummary(entry, context);
  if (entry.kind === "film")
    return completed > 1 ? `Watched · ${completed} times` : completed ? "Watched" : "Unwatched";
  if (entry.kind === "game") {
    if (completed) return completed > 1 ? `Completed · ${completed} times` : "Completed";
    if (played) return "Played";
    return isInProgress(entry) ? "In progress" : "Unplayed";
  }
  // Specials (one-off films within a show) are counted apart from its seasons.
  const specialNumbers = new Set(
    (entry.seasons ?? []).filter((season) => season.special).map((season) => season.number),
  );
  const specials = (entry.seasons ?? []).filter(
    (season) => season.special && season.status !== "in-progress",
  ).length;
  const watched = seasons - specials;
  const available = Math.max(
    airedSeasons(entry, context).filter((season) => !specialNumbers.has(season.number)).length,
    watched,
  );
  const base = `${watched}/${available} season${available === 1 ? "" : "s"} watched${specials ? ` · ${specials} special${specials === 1 ? "" : "s"}` : ""}`;
  const active = inProgressSeasons(entry);
  const progress = !active.length
    ? undefined
    : active.every((season) => season.status === "rewatching")
      ? active.length === 1
        ? `Rewatching S${active[0].number}`
        : `${active.length} seasons rewatching`
      : active.length === 1
        ? `S${active[0].number} in progress`
        : `${active.length} seasons in progress`;
  if (!progress) return base;
  return seasons ? `${base} · ${progress}` : progress;
};

const formatDate = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

const viewingTile = (entry: TrackerEntry, viewing: TrackerViewing) => {
  const active = viewing.status === "in-progress";
  const state =
    viewing.status === "played"
      ? "Played"
      : viewing.status === "completed"
        ? entry.kind === "film"
          ? "Watched"
          : "Completed"
        : "In progress";
  const label =
    viewing.on && active
      ? `${entry.kind === "game" ? "Played" : "Viewed"} ${formatDate(viewing.on)}`
      : viewing.on
        ? formatDate(viewing.on)
        : active
          ? state
          : viewing.status === "played"
            ? "Recorded play"
            : `Recorded ${entry.kind === "game" ? "completion" : "watch"}`;
  return strip<TrackerIslandTile>({
    label,
    rating: viewing.rating,
    completed: viewing.status !== "in-progress" || undefined,
    state,
    progress: active || undefined,
    completion: viewing.completion,
  });
};

const seasonTile = (season: DisplaySeason, context: TrackerContext) => {
  const upcoming = isUpcomingSeason(season, context);
  const rewatching = season.record?.status === "rewatching";
  const state = seasonState(season);
  const completed = isCompletedSeason(season.record);
  return strip<TrackerIslandTile>({
    label: season.record?.special ? "Special" : `S${season.number}`,
    season: season.number,
    premieredOn: season.premieredOn,
    name: season.record?.label,
    rating: completed ? season.record?.rating : undefined,
    completed: completed || undefined,
    state: rewatching ? "Completed · Rewatching" : state,
    progress: (!upcoming && state === "In progress") || undefined,
    upcoming: upcoming || undefined,
  });
};

const strip = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T;

export type TrackerCard = {
  entry: TrackerEntry;
  favourite: boolean;
  kindLabel: string;
  year?: string;
  history: string;
  rating?: number;
  ratingTitle: string;
  inProgress: boolean;
  poster?: TrackerIslandPoster;
  island: TrackerIslandEntry;
};

export type TrackerPage = {
  cards: TrackerCard[];
  counts: Record<TrackerEntry["kind"], number>;
  inProgressCount: number;
  favourites: TrackerCard[];
  featured: TrackerCard[];
  island: TrackerIsland;
};

export const buildTrackerPage = (
  collection: TrackerCollection,
  context: TrackerContext,
  poster: (id: string) => TrackerIslandPoster | undefined,
): TrackerPage => {
  const favouriteIds = new Set(collection.favourites.ids);
  const cards = collection.entries
    .map((entry) => ({ entry, summary: entrySummary(entry, context) }))
    .toSorted(compareTrackerEntries)
    .map(({ entry, summary }): TrackerCard => {
      const favourite = favouriteIds.has(entry.id);
      const inProgress = isInProgress(entry);
      const year = yearLabel(entry, context);
      const history = historyLabel(entry, context);
      const image = poster(entry.id);
      const catalogue = catalogFor(entry, context);
      const recency =
        summary.lastDate &&
        `Last ${entry.kind === "game" ? "played" : "viewed"} ${formatDate(summary.lastDate)}`;
      const island = strip<TrackerIslandEntry>({
        id: entry.id,
        kind: entry.kind,
        title: entry.title,
        favourite: favourite || undefined,
        rating: summary.rating,
        inProgress: inProgress || undefined,
        year,
        summary: history,
        recency,
        ...(entry.kind === "tv"
          ? {
              seasons: displaySeasons(entry, context).map((season) => seasonTile(season, context)),
              catalogue: catalogue && { name: catalogue.source.name, url: catalogue.source.url },
            }
          : {
              viewings: (entry.viewings ?? []).map((viewing) => viewingTile(entry, viewing)),
            }),
      });
      return {
        entry,
        favourite,
        kindLabel: kindLabel(entry.kind),
        year,
        history,
        rating: summary.rating,
        ratingTitle:
          summary.rating === undefined
            ? "Unrated"
            : entry.kind === "tv"
              ? "Average of recorded season ratings, weighted by episodes"
              : "Average recorded rating",
        inProgress,
        poster: image,
        island,
      };
    });
  const byId = new Map(cards.map((card) => [card.entry.id, card]));
  const favourites = collection.favourites.ids.map((id) => byId.get(id)!);
  return {
    cards,
    counts: {
      film: cards.filter((card) => card.entry.kind === "film").length,
      tv: cards.filter((card) => card.entry.kind === "tv").length,
      game: cards.filter((card) => card.entry.kind === "game").length,
    },
    inProgressCount: cards.filter((card) => card.inProgress).length,
    favourites,
    featured: favourites.slice(0, collection.favourites.deckSize),
    island: {
      deckSize: collection.favourites.deckSize,
      favourites: collection.favourites.ids,
      entries: cards.map((card) => card.island),
    },
  };
};
