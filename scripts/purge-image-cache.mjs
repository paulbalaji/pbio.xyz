import { purgeCache } from "./lib/cloudflare-cache.mjs";

purgeCache({ purge_everything: true });
console.log("Purged the pbio.xyz zone cache.");
