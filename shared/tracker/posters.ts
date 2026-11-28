import { trackerPosters } from "../../config/tracker-posters";
import { trackerPosterWidths } from "../images/tracker-poster-keys";

export type TrackerPosterImage = {
  src: string;
  srcset?: string;
  sizes?: string;
  width: number;
  height: number;
};

// Matches the .tracker-grid columns in src/styles/tracker.css: 3 columns up to 600px, 4 up to
// 850px, then 5-6 columns capped by the 1280px page at roughly 190-200 CSS px per card.
export const trackerPosterCardSizes = "(max-width: 600px) 31vw, (max-width: 850px) 23vw, 200px";

const posterUrl = (key: string, width: number) => `/r2/${key}?w=${width}&f=auto`;

export const trackerPosterImage = (
  id: string,
  sizes: string = trackerPosterCardSizes,
): TrackerPosterImage | undefined => {
  const poster = trackerPosters[id];

  if (!poster) {
    return undefined;
  }

  // Renditions are never upscaled, so describe each candidate by the width it actually has and
  // drop rungs that collapse onto the same pixel width (most sources are 480-600px wide).
  const candidates = new Map<number, string>();

  for (const width of trackerPosterWidths) {
    const actualWidth = Math.min(width, poster.width);

    if (!candidates.has(actualWidth)) {
      candidates.set(actualWidth, posterUrl(poster.key, width));
    }
  }

  return {
    src: posterUrl(poster.key, 400),
    srcset: [...candidates].map(([width, url]) => `${url} ${width}w`).join(", "),
    sizes,
    width: poster.width,
    height: poster.height,
  };
};
