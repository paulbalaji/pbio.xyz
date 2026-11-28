import entries from "./entries.json" with { type: "json" };
import favourites from "./favourites.json" with { type: "json" };
import { parseTrackerCollection } from "./schema.ts";

// Throws on invalid data, so a bad edit fails the build rather than shipping.
export const trackerCollection = parseTrackerCollection(entries, favourites);
