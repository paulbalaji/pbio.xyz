// Client-safe Tracker rendering helpers and the JSON island contract.
// Must not import anything from @config/* (directly or transitively): this ships to the browser.

export type TrackerKind = "film" | "tv" | "game";

export type TrackerIslandPoster = {
  src: string;
  srcset?: string;
  sizes?: string;
  width: number;
  height: number;
};

/** One tile in the detail modal: a TV season, or a film watch / game playthrough. */
export type TrackerIslandTile = {
  /** "S1" for seasons; a date or "Recorded watch" for viewings. */
  label: string;
  season?: number;
  premieredOn?: string;
  /** Season/chapter/part label, e.g. "Seamen". */
  name?: string;
  rating?: number;
  completed?: true;
  /** "Completed", "Completed · Rewatching", "In progress", "Unwatched", "Watched", "Played". */
  state: string;
  progress?: true;
  upcoming?: true;
  /** Game/film viewings: how far it went, e.g. "Main story", "100% achievements". */
  completion?: string;
};

export type TrackerIslandEntry = {
  id: string;
  kind: TrackerKind;
  title: string;
  favourite?: true;
  rating?: number;
  inProgress?: true;
  year?: string;
  summary: string;
  /** "Last viewed …" line. */
  recency?: string;
  /** TV season grid. */
  seasons?: TrackerIslandTile[];
  /** Film watches / game playthroughs. */
  viewings?: TrackerIslandTile[];
  catalogue?: { name: string; url: string };
  /** Public title pages (Letterboxd, TrueAchievements, Apple TV). */
};

export type TrackerIsland = {
  deckSize: number;
  /** Favourite ids in carousel order. */
  favourites: string[];
  entries: TrackerIslandEntry[];
};

export const trackerIslandId = "tracker-data";

/**
 * Deck covers: matches the .stack-cover widths in src/styles/tracker.css, except on tablets where
 * it borrows the grid's 23vw so the fan and the grid resolve to the same rendition (one fetch).
 */
export const trackerDeckSizes =
  "(max-width: 600px) 88px, (max-width: 850px) 23vw, (max-width: 1100px) 130px, 160px";
/** Detail modal cover: matches the .detail-head poster column in src/styles/tracker.css. */
export const trackerDetailSizes = "(max-width: 600px) 95px, 145px";

/** Fold case, accents and punctuation: "Pokémon" → "pokemon", "Spider-Man" → "spiderman". */
export const normalizeTrackerSearch = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

export const esc = (value: string | number) =>
  String(value).replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!,
  );

export const kindLabel = (kind: TrackerKind) => ({ film: "Film", tv: "TV", game: "Game" })[kind];

export const coverHue = (id: string) =>
  Array.from(id).reduce((hash, character) => (hash * 31 + character.charCodeAt(0)) >>> 0, 17) % 360;

export const formatRating = (rating: number) => Number(rating.toFixed(1));

export const scoreHtml = (rating?: number) =>
  rating === undefined
    ? '<span class="unrated" role="img" aria-label="Unrated">—</span>'
    : `<svg class="tracker-score-mark" aria-hidden="true"><use href="#tracker-icon-spark"/></svg> ${formatRating(rating)}<small>/10</small>`;

export const completionIcon = () =>
  `<svg class="season-completion-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 4 4 10-10" /></svg>`;

const ratingBand = (rating: number | undefined, completed: boolean) =>
  rating === undefined
    ? completed
      ? "unrated-completed"
      : "unrated"
    : rating >= 9
      ? "excellent"
      : rating >= 8
        ? "great"
        : rating >= 7
          ? "good"
          : rating >= 6
            ? "mixed"
            : "low";

// Blend fractional ratings between their neighbouring integer colours.
const ratingAttributes = (rating?: number) => {
  if (rating === undefined) return "";
  const value = Math.max(0, Math.min(10, rating));
  const lower = Math.floor(value);
  const upper = Math.ceil(value);
  const fill =
    lower === upper
      ? `var(--rating-${lower})`
      : `color-mix(in oklch, var(--rating-${lower}) ${Number(((upper - value) * 100).toFixed(2))}%, var(--rating-${upper}))`;
  return `data-rating="${value}" data-perfect="${value === 10}" style="--season-fill: ${fill}"`;
};

// Animated rim for perfect scores (see .tracker-rim in src/styles/tracker.css).
const perfectRim = (rating?: number) =>
  rating === 10 ? '<span class="tracker-rim tile-rim" aria-hidden="true"><span></span></span>' : "";

const seasonTile = (tile: TrackerIslandTile) => {
  const { rating, upcoming, name } = tile;
  const releaseYear = tile.premieredOn?.slice(0, 4);
  return `<article class="season-rating-tile" data-band="${ratingBand(rating, !!tile.completed)}" ${ratingAttributes(rating)} data-progress="${!!tile.progress}" data-upcoming="${!!upcoming}" data-season="${tile.season}" aria-label="${tile.label === "Special" ? "Special" : `Season ${tile.season}`}${releaseYear ? `, ${esc(releaseYear)}` : ""}${name ? `, ${esc(name)}` : ""}${upcoming ? ", upcoming" : `, ${rating === undefined ? "unrated" : `${formatRating(rating)} out of 10`}`}, ${esc(tile.state.toLowerCase())}.">${perfectRim(rating)}<div class="season-tile-heading"><span class="season-tile-label">${esc(tile.label)}</span>${releaseYear ? `<time class="season-tile-year" datetime="${esc(tile.premieredOn!)}">${esc(releaseYear)}</time>` : ""}</div>${name ? `<span class="season-tile-rating-label">${esc(name)}</span>` : ""}${upcoming ? '<span class="season-upcoming-badge">Upcoming</span>' : `<strong>${rating === undefined ? (tile.completed ? completionIcon() : "—") : formatRating(rating)}</strong>`}${upcoming ? '<span class="season-release-note">Not released</span>' : `<span class="season-tile-state">${esc(tile.state)}</span>`}${rating === undefined && !upcoming ? '<span class="season-tile-rating-label">Unrated</span>' : ""}</article>`;
};

const viewingTile = (tile: TrackerIslandTile) => {
  const { rating, completion } = tile;
  return `<article class="season-rating-tile" data-band="${ratingBand(rating, !!tile.completed)}" ${ratingAttributes(rating)} data-progress="${!!tile.progress}" aria-label="${esc(tile.label)}, ${rating === undefined ? "unrated" : `${formatRating(rating)} out of 10`}, ${esc(tile.state.toLowerCase())}${completion ? `, ${esc(completion)}` : ""}.">${perfectRim(rating)}<span class="season-tile-label">${esc(tile.label)}</span><strong>${rating === undefined ? (tile.completed ? completionIcon() : "—") : formatRating(rating)}</strong><span class="season-tile-state">${esc(tile.state)}</span>${completion ? `<span class="season-tile-rating-label season-tile-completion">${esc(completion)}</span>` : ""}${rating === undefined ? '<span class="season-tile-rating-label">Unrated</span>' : ""}</article>`;
};

export const posterImgHtml = (poster: TrackerIslandPoster) =>
  `<img src="${esc(poster.src)}"${poster.srcset ? ` srcset="${esc(poster.srcset)}"` : ""}${poster.sizes ? ` sizes="${esc(poster.sizes)}"` : ""} alt="" width="${poster.width}" height="${poster.height}" />`;

// Posters are not in the island: the client reuses the matching grid card's <img>.
export const renderTrackerDetail = (entry: TrackerIslandEntry, poster?: TrackerIslandPoster) => {
  const history = entry.seasons
    ? `<section class="season-overview" aria-label="Seasons"><div class="season-rating-grid" title="Scores average the rated, completed watches of each season.">${entry.seasons.map(seasonTile).join("")}</div>${entry.catalogue ? `<a class="season-source" href="${esc(entry.catalogue.url)}" target="_blank" rel="noopener noreferrer" title="Season catalogue from ${esc(entry.catalogue.name)}; ratings are Paul’s">${esc(entry.catalogue.name)}</a>` : ""}</section>`
    : `<section class="season-overview" aria-label="${entry.kind === "game" ? "Play history" : "Watches"}"><div class="season-rating-grid">${(entry.viewings ?? []).map(viewingTile).join("")}</div></section>`;
  return `<div class="detail-head"><div class="detail-cover" style="--poster-hue: ${coverHue(entry.id)}">${poster ? posterImgHtml(poster) : `<span class="cover-fallback" data-kind-label="${kindLabel(entry.kind)}">${esc(entry.title)}</span>`}</div><div><span class="detail-kicker">${kindLabel(entry.kind)}</span><h2 id="detail-title" tabindex="-1"><span class="detail-title-text">${esc(entry.title)}</span></h2>${entry.year ? `<p class="detail-year">${esc(entry.year)}</p>` : ""}<p class="detail-summary">${esc(entry.summary)}${entry.recency ? `<span class="detail-recency">${esc(entry.recency)}</span>` : ""}</p>${entry.rating === undefined ? "" : `<span class="detail-rating" title="Average of recorded ${entry.kind === "tv" ? "season ratings, weighted by episodes" : "ratings"}">${scoreHtml(entry.rating)}</span>`}</div></div><div class="detail-body">${history}</div>`;
};
