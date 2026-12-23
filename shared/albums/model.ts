import { getAlbumParts, type AlbumConfig } from "@config/albums";
import { formatDateLabel } from "@config/dates";
import { mapWithConcurrency } from "@shared/concurrency";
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

  const partLabels = getAlbumParts(album.slug)?.map((part) => `${part.title} photograph`);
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
        alt: partLabels?.includes(image.alt) ? `${album.title} photograph` : image.alt,
        capturedAt: image.capturedAt,
        width: image.width,
        height: image.height,
      })),
    },
  ];
};

type AlbumViewEnv = AlbumConfigEnv & { PHOTO_BUCKET?: R2Bucket };

const loadGalleryPhotos = async (album: AlbumConfig, env: AlbumViewEnv) => {
  const parts = getAlbumParts(album.slug);
  if (!parts) return loadAlbumImages(album, env.PHOTO_BUCKET, env);

  // Preserve the source order and never cache a partial trip as a complete gallery.
  const batches = await mapWithConcurrency(parts, 4, async (part) => {
    if (part.visibility !== "public" || part.listed === false) {
      throw new Error("A combined album requires public sources");
    }
    const images = await loadAlbumImages(part, env.PHOTO_BUCKET, env);
    if (!images.length) throw new Error(`Missing photos for ${part.slug}`);
    return images;
  });
  return batches.flat();
};

export const getAlbumView = async (album: AlbumConfig, env: AlbumViewEnv): Promise<AlbumView> => ({
  ...album,
  sections: getAlbumSections(album, await loadGalleryPhotos(album, env)),
});
