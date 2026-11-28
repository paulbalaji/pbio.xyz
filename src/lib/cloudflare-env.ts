import { env } from "cloudflare:workers";
import type { AlbumConfigEnv } from "@shared/albums/config";

export type SiteEnv = AlbumConfigEnv & {
  IMAGE_WORKER_ORIGIN?: string;
  IMAGE_SERVICE?: Fetcher;
  PHOTO_BUCKET?: R2Bucket;
  WEB_VITALS?: AnalyticsEngineDataset;
  ALBUM_AUTH_RATE_LIMIT?: RateLimit;
};

export const siteEnv = env as SiteEnv;
