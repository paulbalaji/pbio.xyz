export type LightboxImage = {
  src: string;
  alt: string;
  ratio: number;
};

export type CollectionSlideshow = { projectSlug: string; photos: LightboxImage[] }[];
