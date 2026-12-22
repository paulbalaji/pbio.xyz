import type { AlbumConfig } from "@config/albums";
import { formatDateLabel } from "@config/dates";
import type { AlbumConfigEnv } from "./config";
import { type AlbumImage, loadAlbumImages } from "./manifest";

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

const getAlbumSections = (album: AlbumConfig, photos: AlbumImage[]): AlbumSection[] => {
  if (photos.length === 0) {
    return [];
  }

  const imageKey = (image: AlbumImage) =>
    album.dedupeBy === "capture-time-and-dimensions"
      ? `${image.capturedAt}|${image.width}x${image.height}`
      : image.src;
  const images = [...new Map(photos.map((image) => [imageKey(image), image])).values()];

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

export const getAlbumView = async (
  album: AlbumConfig,
  env: AlbumConfigEnv & { PHOTO_BUCKET?: R2Bucket },
): Promise<AlbumView> => {
  const photos = await loadAlbumImages(album, env.PHOTO_BUCKET, env);

  return {
    ...album,
    sections: getAlbumSections(album, photos),
  };
};
