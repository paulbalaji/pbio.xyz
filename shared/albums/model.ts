import { listedAlbums, type AlbumConfig } from "@config/albums";
import { formatDateLabel } from "@config/dates";
import { type AlbumManifest, loadAlbumManifest } from "./manifest";

export type AlbumSummary = AlbumConfig & {
  locked: boolean;
};

export type AlbumSection = {
  title: string;
  images: {
    src: string;
    alt: string;
    capturedAt: string;
    width: number;
    height: number;
  }[];
};

export type AlbumView = AlbumConfig & {
  sections: AlbumSection[];
};

const getAlbumSections = (
  album: AlbumConfig,
  manifest: AlbumManifest | undefined,
): AlbumSection[] => {
  if (!manifest || manifest.images.length === 0) {
    return [];
  }

  const imageKey = (image: AlbumManifest["images"][number]) =>
    album.dedupeBy === "capture-time-and-dimensions"
      ? `${image.capturedAt}|${image.width}x${image.height}`
      : image.src;
  const images = [...new Map(manifest.images.map((image) => [imageKey(image), image])).values()];

  return [
    {
      title: formatDateLabel(album.date, album.dateDisplay ?? "month") ?? album.title,
      images: images.map((image) => ({
        src: image.src,
        alt: image.alt,
        capturedAt: image.capturedAt,
        width: image.width,
        height: image.height,
      })),
    },
  ];
};

export const albumSummary = (album: AlbumConfig): AlbumSummary => ({
  ...album,
  locked: album.visibility === "password",
});

export const listListedAlbums = () => listedAlbums.map(albumSummary);

export const getAlbumView = async (album: AlbumConfig, bucket?: R2Bucket): Promise<AlbumView> => {
  const manifest = await loadAlbumManifest(bucket, album);

  return {
    ...album,
    sections: getAlbumSections(album, manifest),
  };
};
