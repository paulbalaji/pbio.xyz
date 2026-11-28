import {
  getAlbumPasswordHash,
  getRuntimeAlbumBySlug,
  type AlbumConfigEnv,
} from "@shared/albums/config";
import { verifyAlbumSession } from "./album-session";

export const getUnlockedAlbumSlugs = async (
  slugs: string[],
  request: Request,
  env: AlbumConfigEnv,
) =>
  new Set(
    (
      await Promise.all(
        slugs.map(async (slug) => {
          const album = getRuntimeAlbumBySlug(slug, env);

          return album &&
            (await verifyAlbumSession(slug, getAlbumPasswordHash(album, env), request, env))
            ? slug
            : undefined;
        }),
      )
    ).filter((slug): slug is string => typeof slug === "string"),
  );
