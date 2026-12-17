// Tracker data + view-model tests. Run with `pnpm tracker:test`.
// Collection-wide checks are invariants, so routine data edits need no test changes; the pinned
// facts below are verified identities and dates that must not regress.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const { trackerCollection } = await import("../config/tracker/collection.ts");
const { parseTrackerCollection } = await import("../config/tracker/schema.ts");
const { trackerSeasonCatalog, parseTrackerSeasons } = await import("../config/tracker/seasons.ts");
const tracker = await import("../src/lib/tracker.ts");
const { formatRating, normalizeTrackerSearch, renderTrackerDetail } =
  await import("../src/lib/tracker-render.ts");

const { entries, favourites } = trackerCollection;
const today = "2026-09-28";
const context = { today };
const lookup = (id) => {
  const entry = entries.find((item) => item.id === id);
  assert.ok(entry, id);
  return entry;
};
const history = (id, ctx = context) => tracker.historyLabel(lookup(id), ctx);
const ids = (list) => list.map((entry) => entry.id).toSorted();

// Collection shape.
const kinds = ["film", "tv", "game"];
const count = (kind) => entries.filter((entry) => entry.kind === kind).length;
for (const kind of kinds) assert.ok(count(kind) > 0, `no ${kind} entries`);
assert.equal(
  kinds.reduce((sum, kind) => sum + count(kind), 0),
  entries.length,
);
assert.equal(new Set(entries.map((entry) => entry.id)).size, entries.length);
assert.ok(favourites.deckSize > 0 && favourites.deckSize <= favourites.ids.length);
for (const id of favourites.ids) assert.ok(lookup(id), id);

// Every TV entry has a season catalogue, and every catalogue belongs to a TV entry.
const tvIds = ids(entries.filter((entry) => entry.kind === "tv"));
assert.deepEqual(
  tvIds.filter((id) => !trackerSeasonCatalog[id]),
  [],
  "TV entries without a catalogue",
);
assert.deepEqual(
  Object.keys(trackerSeasonCatalog).filter((id) => !tvIds.includes(id)),
  [],
  "catalogues without a TV entry",
);

// Hand-authored season overrides apply at load; the snapshot validator fails closed.
assert.equal(tracker.yearLabel(lookup("breaking-bad"), context), "2008–2013");
// The original Grand Tour: three seasons, then each special as its own one-episode season.
const grandTour = trackerSeasonCatalog["the-grand-tour"];
assert.deepEqual(
  [grandTour.status, grandTour.seasons.length, grandTour.seasons.at(-1)],
  ["Ended", 11, { number: 11, premieredOn: "2024-09-13", episodes: 1 }],
);
assert.equal(tracker.yearLabel(lookup("the-grand-tour"), context), "2016–2024");
assert.equal(history("the-grand-tour"), "3/3 seasons watched · 8 specials");
const tvShow = { tvmaze: 1, url: "https://www.tvmaze.com/shows/1/x", seasons: [{ number: 1 }] };
const rejectsSeasons = (snapshot, pattern) =>
  assert.throws(() => parseTrackerSeasons(snapshot), pattern);
rejectsSeasons({ x: { ...tvShow, name: "X" } }, /^Error: Tracker seasons: x: unknown key name$/);
rejectsSeasons(
  { x: { ...tvShow, url: "https://example.com/" } },
  /x\.url: expected the TVmaze page/,
);
rejectsSeasons(
  { x: { ...tvShow, seasons: [{ number: 2 }, { number: 1 }] } },
  /unique and ascending$/,
);
rejectsSeasons({ x: tvShow, y: tvShow }, /y: TVmaze identity 1:all is already used$/);
rejectsSeasons(
  { x: { ...tvShow, overrides: { seasons: [{ number: 0 }] } } },
  /overrides\.seasons\[0\]\.number: expected a positive/,
);
rejectsSeasons({ x: { tvmaze: null, seasons: [{ number: 1 }] } }, /x\.source: expected an object$/);

// In progress means exactly what the data says: an in-progress or rewatching record.
const hasActiveRecord = (entry) =>
  (entry.seasons ?? []).some((season) => season.status !== "completed") ||
  (entry.viewings ?? []).some((viewing) => viewing.status === "in-progress");
const current = entries.filter(hasActiveRecord);
for (const entry of entries)
  assert.equal(tracker.isInProgress(entry), hasActiveRecord(entry), entry.id);
for (const entry of current)
  assert.match(tracker.historyLabel(entry, context), /in progress|rewatching/i, entry.id);

// In progress first, then the latest `on` on any record (or lastActivityOn), then title.
const order = (collection, ctx = context) =>
  tracker.buildTrackerPage(collection, ctx, () => undefined).island.entries.map((e) => e.id);
const records = (entry) => [...(entry.viewings ?? []), ...(entry.seasons ?? [])];
const latestOf = (entry, list) =>
  [...list.map((record) => record.on), entry.lastActivityOn].filter(Boolean).toSorted().at(-1);
for (const entry of entries) {
  const summary = tracker.entrySummary(entry);
  assert.equal(summary.sortDate, latestOf(entry, records(entry)), entry.id);
  // "Last viewed" skips in-progress records: they are dated but not finished viewings.
  const settled = records(entry).filter((record) => record.status !== "in-progress");
  assert.equal(summary.lastDate, latestOf(entry, settled), entry.id);
}

// Only aired-vs-upcoming seasons depend on the build date: any two dates between the same pair of
// catalogue premieres render the same page.
const premieres = Object.values(trackerSeasonCatalog)
  .flatMap((catalogue) => catalogue.seasons.map((season) => season.premieredOn))
  .filter(Boolean)
  .toSorted();
const dayBefore = (date) =>
  new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
// Both ends of today's window between premieres (the window may start on a premiere day).
const otherDays = [
  premieres.findLast((date) => date <= today) ?? "2000-01-01",
  dayBefore(premieres.find((date) => date > today) ?? "2100-01-01"),
].filter((date) => date !== today);
assert.ok(otherDays.length > 0);
const rendered = (ctx) => {
  const built = tracker.buildTrackerPage(trackerCollection, ctx, () => undefined);
  return JSON.stringify({
    ...built,
    details: built.island.entries.map((entry) => renderTrackerDetail(entry)),
  });
};
const renderedToday = rendered(context);
for (const day of otherDays)
  assert.equal(rendered({ today: day }), renderedToday, `page differs at ${day}`);

// Verified history.
// Doctor Who eras keep the original series labels; grouped specials count as seasons.
const doctorWho2005 = lookup("doctor-who-2005-2017");
const doctorWho2018 = lookup("doctor-who-2018-2021");
const doctorWho2023 = lookup("doctor-who-2023-2025");
assert.deepEqual(
  doctorWho2005.seasons.map((season) => season.rating),
  [8.5, 8.5, 7.5, 9.5, 8, 9, 7.5, 8, 8, 9, 9.5],
);
assert.deepEqual(
  doctorWho2018.seasons.map((season) => season.rating),
  [6, 3, 7],
);
assert.deepEqual(
  doctorWho2023.seasons.map((season) => season.rating),
  [7, 3, 1],
);
assert.equal(doctorWho2005.seasons[4].label, "Specials");
assert.equal(doctorWho2005.seasons[4].special, undefined);
assert.equal(doctorWho2005.seasons[5].label, "Series 5");
assert.equal(doctorWho2018.seasons[0].label, "Series 11");
assert.deepEqual(
  doctorWho2023.seasons.map((season) => season.label),
  ["Specials", "Series 14", "Series 15"],
);
for (const [entry, years, seasons] of [
  [doctorWho2005, "2005–2017", 11],
  [doctorWho2018, "2018–2021", 3],
  [doctorWho2023, "2023–2025", 3],
]) {
  assert.equal(tracker.yearLabel(entry, context), years);
  assert.equal(history(entry.id), `${seasons}/${seasons} seasons watched`);
  assert.equal(trackerSeasonCatalog[entry.id].seasons.length, seasons);
  assert.ok(entry.seasons.every((season) => season.status === "completed" && !season.on));
}
assert.equal(trackerSeasonCatalog[doctorWho2005.id].seasons[4].episodes, 5);
assert.equal(trackerSeasonCatalog[doctorWho2005.id].seasons[5].premieredOn, "2010-04-03");
assert.deepEqual(trackerSeasonCatalog[doctorWho2023.id].seasons[0], {
  number: 1,
  premieredOn: "2023-11-25",
  episodes: 3,
});
assert.equal(doctorWho2023.seasons[0].special, undefined);
assert.equal(
  entries.some((entry) => entry.id === "doctor-who-2005"),
  false,
);
assert.equal(history("loki"), "2/2 seasons watched");
const mandalorian = lookup("the-mandalorian").seasons.find((season) => season.number === 3);
assert.equal(mandalorian.status, "completed");
assert.equal(mandalorian.on, undefined);
assert.equal(lookup("friends").seasons.find((s) => s.number === 10).on, "2026-09-25");

// Cybertron is one trilogy with its chapter labels and dates.
assert.equal(entries.filter((e) => e.id.startsWith("transformers-war-for-cybertron-")).length, 1);
assert.deepEqual(
  lookup("transformers-war-for-cybertron-trilogy").seasons.map((season) => [
    season.number,
    season.label,
    season.status,
    season.on,
  ]),
  [
    [1, "Siege", "completed", "2021-12-30"],
    [2, "Earthrise", "completed", "2022-01-01"],
    [3, "Kingdom", "completed", "2022-01-04"],
  ],
);

// Separate identities.
for (const id of ["lightspeed-rescue", "time-force", "spd", "mystic-force"])
  assert.equal(lookup(`power-rangers-${id}`).seasons.length, 1, id);
assert.equal(lookup("the-grand-tour").year, 2016);
assert.deepEqual(
  lookup("the-grand-tour")
    .seasons.slice(3)
    .map((s) => s.label),
  [
    "Seamen",
    "A Massive Hunt",
    "Lochdown",
    "Carnage a Trois",
    "A Scandi Flick",
    "Eurocrash",
    "Sand Job",
    "One for the Road",
  ],
);
assert.equal(lookup("the-grand-tour-2026").year, 2026);

// Removed / excluded titles stay absent.
for (const id of [
  "power-rangers",
  "the-gentlemen-2024",
  "super-time-force",
  "super-8",
  "tiny-world",
  "dating-around",
])
  assert.equal(
    entries.some((entry) => entry.id === id),
    false,
    id,
  );

// Films are binary; sports games are "Played"; TrueAchievements completions keep their dates.
for (const entry of entries.filter((candidate) => candidate.kind === "film")) {
  assert.ok(
    entry.viewings.every((viewing) => viewing.status === "completed"),
    entry.id,
  );
  assert.equal(tracker.isInProgress(entry), false, entry.id);
}
for (const entry of entries.filter(
  (e) => e.kind === "game" && /^(fifa|ea-sports-fc|f1)-/.test(e.id),
))
  assert.equal(tracker.historyLabel(entry, context), "Played", entry.id);
assert.equal(lookup("halo-reach").viewings[0].on, "2013-03-31");

// Status helpers on synthetic entries.
const game = { id: "status-test-game", kind: "game", title: "Game" };
const played = { ...game, viewings: [{ status: "played", rating: 7.5, on: "2026-09-21" }] };
assert.equal(tracker.historyLabel(played, context), "Played");
assert.equal(tracker.isInProgress(played), false);
const playedSummary = tracker.entrySummary(played);
assert.deepEqual(
  [playedSummary.completed, playedSummary.played, playedSummary.rating, playedSummary.lastDate],
  [0, 1, 7.5, "2026-09-21"],
);
const active = { ...game, viewings: [{ status: "in-progress", on: "2020-01-01" }] };
assert.equal(tracker.historyLabel(active, context), "In progress");
assert.equal(tracker.isInProgress(active), true);
// A dated in-progress record orders the grid but is not a "Last viewed/played" date.
assert.deepEqual(
  [tracker.entrySummary(active).lastDate, tracker.entrySummary(active).sortDate],
  [undefined, "2020-01-01"],
);
assert.equal(
  tracker.historyLabel({ ...game, viewings: [{ status: "in-progress" }] }, context),
  "In progress",
);
assert.equal(
  tracker.historyLabel({ ...game, viewings: [{ status: "completed" }] }, context),
  "Completed",
);
const film = { id: "x-film", kind: "film", title: "X", viewings: [{ status: "completed" }] };
assert.equal(
  tracker.historyLabel(
    { ...film, viewings: [{ status: "completed" }, { status: "completed" }] },
    context,
  ),
  "Watched · 2 times",
);

// TV status on synthetic shows with an injected catalogue.
const catalogueFor = (seasons, extra = []) => ({
  source: { name: "TVmaze", url: "https://www.tvmaze.com/shows/1/x" },
  seasons: [
    ...Array.from({ length: seasons }, (_, index) => ({
      number: index + 1,
      premieredOn: `${2000 + index}-01-01`,
    })),
    ...extra,
  ],
});
const completedSeasons = (seasons, rating) =>
  Array.from({ length: seasons }, (_, index) => ({
    number: index + 1,
    status: "completed",
    rating,
  }));
const watching = {
  id: "x-watching",
  kind: "tv",
  title: "Watching",
  seasons: [...completedSeasons(5, 8), { number: 6, status: "in-progress" }],
};
const rewatching = {
  id: "x-rewatching",
  kind: "tv",
  title: "Rewatching",
  seasons: [
    { number: 1, status: "rewatching", rating: 9, on: "2020-01-01" },
    ...completedSeasons(9, 8).slice(1),
  ],
};
const tvContext = (ctx) => ({
  ...ctx,
  catalog: {
    "x-watching": catalogueFor(6, [{ number: 7, premieredOn: "2030-01-01" }]),
    "x-rewatching": catalogueFor(9),
  },
});
assert.equal(
  tracker.historyLabel(watching, tvContext(context)),
  "5/6 seasons watched · S6 in progress",
);
// The build date still decides which catalogue seasons have aired.
assert.equal(
  tracker.historyLabel(watching, tvContext({ today: "2030-01-01" })),
  "5/7 seasons watched · S6 in progress",
);
assert.equal(
  tracker.historyLabel(rewatching, tvContext(context)),
  "9/9 seasons watched · Rewatching S1",
);
assert.equal(tracker.entrySummary(rewatching).rating, 73 / 9);

// TV ratings weigh rated seasons by catalogue episode count; in-progress seasons never count, and
// one rated season without a count falls back to the plain mean.
const weightedShow = {
  id: "x-weighted",
  kind: "tv",
  title: "Weighted",
  seasons: [
    { number: 1, status: "completed", rating: 10 },
    { number: 2, status: "rewatching", rating: 6, on: "2020-01-01" },
    { number: 3, status: "in-progress", on: "2020-01-01" },
  ],
};
const episodeCatalogue = (...counts) => ({
  ...context,
  catalog: {
    "x-weighted": {
      ...catalogueFor(0),
      seasons: counts.map((episodes, index) => ({ number: index + 1, episodes })),
    },
  },
});
const summaryRating = (ctx) => tracker.entrySummary(weightedShow, ctx).rating;
assert.equal(summaryRating(episodeCatalogue(3, 1, 20)), 9);
assert.equal(summaryRating(episodeCatalogue(3, undefined, 20)), 8);
assert.equal(summaryRating(context), 8);
rejectsSeasons(
  { x: { ...tvShow, seasons: [{ number: 1, episodes: 0 }] } },
  /seasons\[0\]\.episodes: expected a positive integer$/,
);

// Real data: exact episode-weighted means, and weighting visibly moves a displayed rating.
const realRating = (id) => tracker.entrySummary(lookup(id), context).rating;
const weightedMean = (id) => {
  const catalogue = trackerSeasonCatalog[id].seasons;
  const rated = lookup(id).seasons.filter(
    (season) => season.rating !== undefined && season.status !== "in-progress",
  );
  const episodes = rated.map(
    (season) => catalogue.find((s) => s.number === season.number).episodes,
  );
  const total = episodes.reduce((sum, value) => sum + value, 0);
  return rated.reduce((sum, season, index) => sum + season.rating * episodes[index], 0) / total;
};
for (const [id, shown, plain] of [
  ["the-grand-tour", 7.7, 7.5],
  ["breaking-bad", 8.7, 8.5],
  ["parks-and-recreation", 8.3, 8.1],
]) {
  assert.equal(realRating(id), weightedMean(id), id);
  assert.equal(formatRating(realRating(id)), shown, id);
  const ratings = lookup(id).seasons.map((season) => season.rating);
  assert.equal(formatRating(ratings.reduce((sum, r) => sum + r, 0) / ratings.length), plain, id);
}

// Active TV seasons, rewatches and games precede newer finished titles; each group sorts by
// latest activity, then title.
const show1 = (id, season, title = id) => ({
  id,
  kind: "tv",
  title,
  seasons: [{ number: 1, status: "completed", on: "2020-01-01" }, season],
});
assert.deepEqual(
  order({
    entries: [
      { ...show1("x-dated", { number: 2, status: "completed" }), lastActivityOn: "2026-10-12" },
      show1("x-rewatch", { number: 2, status: "rewatching", on: "2026-09-20" }),
      show1("x-a", { number: 2, status: "in-progress", on: "2026-09-10" }, "Zed"),
      show1("x-b", { number: 2, status: "in-progress", on: "2026-09-10" }, "Abe"),
      show1("x-old", { number: 2, status: "completed" }),
      { ...active, id: "x-active-game" },
    ],
    favourites: { deckSize: 1, ids: ["x-dated"] },
  }),
  ["x-rewatch", "x-b", "x-a", "x-active-game", "x-dated", "x-old"],
);

// Validation fails loudly, each for its own reason: every case mutates one rule of a valid base.
const show = {
  id: "x-show",
  kind: "tv",
  title: "Y",
  seasons: [{ number: 1, status: "completed" }],
};
const baseGame = { id: "x-game", kind: "game", title: "Z", viewings: [{ status: "played" }] };
const baseFavourites = { deckSize: 1, ids: ["x-film"] };
const base = () => structuredClone([film, show, baseGame]);
assert.equal(parseTrackerCollection(base(), baseFavourites).entries.length, 3);
/** Replace the base entry with `id` (or append), keeping everything else valid. */
const withEntry = (entry) => {
  const list = base();
  const index = list.findIndex((item) => item.id === entry.id);
  if (index === -1) list.push(entry);
  else list[index] = entry;
  return list;
};
const rejects = (entriesValue, favouritesValue, message) =>
  assert.throws(
    () => parseTrackerCollection(entriesValue, favouritesValue),
    (error) => error instanceof Error && message.test(error.message),
    `expected ${message}`,
  );
const rejectsEntry = (entry, message) => rejects(withEntry(entry), baseFavourites, message);
const valid = JSON.parse(read("config/tracker/entries.json"));
const favouritesJson = JSON.parse(read("config/tracker/favourites.json"));
rejects([...valid, valid[0]], favouritesJson, /^Tracker data: entries: duplicate id "[^"]+"$/);
rejects(
  base(),
  { ...baseFavourites, ids: ["missing"] },
  /favourites\.ids: unknown entry "missing"$/,
);
rejects(base(), { deckSize: 1, ids: ["x-film", "x-film"] }, /favourites\.ids: duplicate "x-film"$/);
rejects(base(), { deckSize: 2, ids: ["x-film"] }, /deckSize: 2 exceeds the 1 favourites$/);
rejects(base(), { ...baseFavourites, ids: [] }, /favourites\.ids: expected a non-empty array$/);
const activeShow = { ...show, seasons: [{ number: 1, status: "in-progress", on: today }] };
const activeFavourites = { deckSize: 1, ids: [active.id, activeShow.id] };
assert.deepEqual(
  parseTrackerCollection([...withEntry(activeShow), active], activeFavourites).favourites,
  activeFavourites,
);
rejectsEntry(
  { ...show, seasons: [...show.seasons, { number: 1, status: "completed" }] },
  /\.seasons: duplicate season 1$/,
);
rejectsEntry({ ...film, id: "X Film" }, /\.id: expected a lowercase slug$/);
rejectsEntry({ ...film, kind: "book" }, /\.kind: expected one of film, tv, game$/);
rejectsEntry({ ...film, year: 20 }, /\.year: expected a four-digit year$/);
rejectsEntry({ ...film, ratng: 8 }, /^Tracker data: entries\[0\]: unknown key "ratng"$/);
rejectsEntry(
  { ...film, recentlyWatched: { observedOn: today, position: 1 } },
  /^Tracker data: entries\[0\]: unknown key "recentlyWatched"$/,
);
rejectsEntry({ ...film, viewings: [] }, /\.viewings: expected a non-empty array$/);
rejectsEntry({ ...film, seasons: show.seasons }, /\(x-film\): only TV entries have seasons$/);
rejectsEntry({ ...show, viewings: film.viewings }, /\(x-show\): TV entries record seasons, not/);
rejectsEntry(
  { ...film, viewings: [{ status: "played" }] },
  /viewings\[0\]\.status: expected one of completed$/,
);
rejectsEntry(
  { ...film, viewings: [{ status: "completed", on: "2026-02-30" }] },
  /\.on: expected a real YYYY-MM-DD date$/,
);
for (const rating of [11, 7.3])
  rejectsEntry(
    { ...film, viewings: [{ status: "completed", rating }] },
    /\.rating: expected a rating from 1 to 10 in 0\.5 steps$/,
  );
rejectsEntry(
  { ...film, viewings: [{ status: "completed", completion: "Most of it" }] },
  /\.completion: expected one of /,
);
rejectsEntry(
  { ...film, sources: [{ name: "Letterboxd", url: "https://letterboxd.com/someone/film/x/" }] },
  /sources\[0\]\.url: expected a public title page$/,
);
// The pre-`on` date fields are gone, not aliases.
for (const key of ["finishedOn", "observedOn", "confirmedOn", "lastViewedOn"]) {
  rejectsEntry(
    { ...baseGame, viewings: [{ status: "played", [key]: today }] },
    new RegExp(`viewings\\[0\\]: unknown key "${key}"$`),
  );
  rejectsEntry(
    { ...show, seasons: [{ number: 1, status: "completed", [key]: today }] },
    new RegExp(`seasons\\[0\\]: unknown key "${key}"$`),
  );
}
rejectsEntry(
  { ...baseGame, viewings: [{ status: "in-progress", on: today, rating: 8 }] },
  /viewings\[0\]: an in-progress record has no rating$/,
);
rejectsEntry(
  { ...baseGame, viewings: [{ status: "in-progress" }] },
  /viewings\[0\]: an in-progress record needs an on date$/,
);
rejectsEntry(
  { ...show, seasons: [{ number: 1, status: "in-progress", on: today, rating: 8 }] },
  /seasons\[0\]: an in-progress season has no rating$/,
);
rejectsEntry(
  { ...show, seasons: [{ number: 1, special: true, status: "completed" }] },
  /seasons\[0\]: a special needs a label$/,
);
rejectsEntry(
  { ...show, seasons: [{ number: 1, label: "X", special: false, status: "completed" }] },
  /seasons\[0\]\.special: expected true when present$/,
);
for (const status of ["in-progress", "rewatching"])
  rejectsEntry(
    { ...show, seasons: [{ number: 1, status }] },
    new RegExp(`seasons\\[0\\]: a ${status} season needs an on date$`),
  );

// The page view model: search folding, order, counts, island.
assert.equal(normalizeTrackerSearch("Pokémon: The Series"), "pokemontheseries");
assert.ok(
  normalizeTrackerSearch("Spider-Man: Remastered").includes(normalizeTrackerSearch("spiderman")),
);
assert.ok(normalizeTrackerSearch("Ant-Man").includes(normalizeTrackerSearch("ant man")));
const page = tracker.buildTrackerPage(trackerCollection, context, () => undefined);
assert.equal(page.cards.length, entries.length);
// The client pairs island entries with grid cards by position, then indexes them by id.
assert.deepEqual(
  page.island.entries.map((entry) => entry.id),
  page.cards.map((card) => card.entry.id),
);
for (let index = 1; index < page.cards.length; index++) {
  const [first, second] = [page.cards[index - 1].entry, page.cards[index].entry];
  const pair = [first, second].map((entry) => ({
    entry,
    summary: tracker.entrySummary(entry),
  }));
  assert.ok(tracker.compareTrackerEntries(...pair) < 0, `${first.id} before ${second.id}`);
}
for (const kind of kinds) assert.equal(page.counts[kind], count(kind));
assert.equal(page.inProgressCount, current.length);
assert.deepEqual(ids(page.island.entries.filter((entry) => entry.inProgress)), ids(current));
assert.deepEqual(page.island.favourites, favourites.ids);
assert.equal(page.featured.length, favourites.deckSize);

// The page ships the island as plain JSON: it must survive JSON.stringify/parse unchanged.
assert.deepEqual(JSON.parse(JSON.stringify(page.island)), page.island);

// Detail modal: shared rating format and completion; sources are provenance only, never rendered.
const detail = (id) => renderTrackerDetail(page.island.entries.find((entry) => entry.id === id));
assert.match(detail("the-grand-tour"), /Special, 2019, Seamen, 7 out of 10, completed\./);
assert.match(detail("the-grand-tour"), /Special, 2024, One for the Road, 9 out of 10, completed\./);
const halo = detail("halo-reach");
assert.match(halo, /aria-label="31 Mar 2013, 10 out of 10, completed, Main story\."/);
assert.match(halo, /<strong>10<\/strong><span class="season-tile-state">Completed<\/span>/);
assert.match(halo, /season-tile-completion">Main story</);
assert.doesNotMatch(halo, /trueachievements\.com/);
const synthetic = {
  ...page.island.entries.find((entry) => entry.kind === "game"),
  viewings: [{ label: "Recorded play", state: "Played", completed: true, rating: 7.25 }],
};
const syntheticDetail = renderTrackerDetail(synthetic);
assert.match(syntheticDetail, /Recorded play, 7\.3 out of 10, played\./);
assert.match(syntheticDetail, /<strong>7\.3<\/strong>/);
assert.ok(page.island.entries.every((entry) => !("sources" in entry)));

// Nothing private in the canonical data or the island.
const privateMarkers = [
  /identityBasis/,
  /episodeLabelGroups/,
  /NetflixViewingHistory/,
  /viewingactivity/i,
  /removedTrackerIds/,
  /remainingMinutes/,
  /progressPercent/,
  /"[A-Za-z]*[eE]pisode[A-Za-z]*"\s*:/,
  /notion\.(so|com)/i,
  /library\.playstation/i,
  /trueachievements\.com\/gamer/i,
  /"rewatch"\s*:/,
];
// The same serialization src/pages/tracker.astro inlines.
const islandJson = JSON.stringify(page.island);
for (const marker of privateMarkers) {
  assert.doesNotMatch(read("config/tracker/entries.json"), marker);
  assert.doesNotMatch(islandJson, marker);
}

// Every tracked entry has a poster in the R2 allowlist, and every poster belongs to an entry.
const { trackerPosters } = await import("../config/tracker-posters.ts");
assert.deepEqual(
  entries.map((entry) => entry.id).filter((id) => !trackerPosters[id]),
  [],
  "entries without a poster",
);
assert.deepEqual(
  Object.keys(trackerPosters).filter((id) => !entries.some((entry) => entry.id === id)),
  [],
  "posters without an entry",
);

// The browser bundle must not reach config modules: the client script may import only
// tracker-render, which imports nothing.
const imports = (file) =>
  [...read(file).matchAll(/(?:from\s+|import\s*\(?\s*)"([^"]+)"/g)].map((match) => match[1]);
assert.deepEqual([...new Set(imports("src/scripts/tracker.ts"))], ["../lib/tracker-render"]);
assert.deepEqual(imports("src/lib/tracker-render.ts"), []);

console.log(
  `PASS Tracker: ${entries.length} validated entries (${kinds.map(count).join("/")}), ${favourites.ids.length} favourites, ${current.length} current titles, catalogues match TV entries, build date affects only aired seasons, verified identities and dates, removals absent, schema rejects each bad edit for its own reason, island is plain JSON, private markers absent, client imports no config.`,
);
