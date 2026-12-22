import { albumSocialPreviewWidth, fullscreenWidth } from "./variants.ts";

export const placeholderImage = "data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=";

export const profileImage = (size: number) =>
  `https://avatars.githubusercontent.com/u/10051819?v=4&s=${size}`;

export const youtubeCoverSrc = (videoId: string) =>
  `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`;

// Translate cover URLs saved in existing R2 curation before the site stopped bundling video stills.
export const resolveProjectCoverSrc = (src: string) => {
  const videoId = src.match(/^\/project-covers\/([\w-]{11})(?:-(?:480|720|900))?\.webp$/)?.[1];
  return videoId ? youtubeCoverSrc(videoId) : src;
};

export const transformedImageSrc = (src: string, width: number, quality = 82) => {
  if (!src.startsWith("/r2/albums/")) {
    return src;
  }

  const params = new URLSearchParams({
    f: "auto",
    v: "3",
    w: String(width),
    q: String(quality),
  });

  return `${src}?${params.toString()}`;
};

export const storedPreviewSrc = (src: string, width: number) => {
  if (!src.startsWith("/r2/albums/")) {
    return src;
  }

  const params = new URLSearchParams({
    f: "jpeg",
    w: String(width),
    q: "82",
  });

  return `${src}?${params.toString()}`;
};

export const storedPreviewSrcset = (src: string) =>
  `${storedPreviewSrc(src, 480)} 480w, ${storedPreviewSrc(src, 900)} 900w, ${storedPreviewSrc(src, 1400)} 1400w`;

export const thumbnailSrc = (src: string) =>
  src.startsWith("/r2/albums/") ? transformedImageSrc(src, 900, 80) : resolveProjectCoverSrc(src);

export const thumbnailSrcset = (src: string) => {
  if (src.startsWith("/r2/albums/")) {
    return `${transformedImageSrc(src, 480, 78)} 480w, ${transformedImageSrc(src, 900, 80)} 900w, ${transformedImageSrc(src, 1400, 82)} 1400w`;
  }

  const cover = resolveProjectCoverSrc(src);
  if (cover.startsWith("https://i.ytimg.com/") && cover.endsWith("/maxresdefault.jpg")) {
    return `${cover.replace("/maxresdefault.jpg", "/mqdefault.jpg")} 320w, ${cover} 1280w`;
  }

  return undefined;
};

export const photoSrcset = (src: string) =>
  `${transformedImageSrc(src, 900, 80)} 900w, ${transformedImageSrc(src, 1400, 82)} 1400w, ${transformedImageSrc(src, fullscreenWidth, 84)} ${fullscreenWidth}w`;

export const socialImage = (
  image: { src: string; width: number; height: number },
  width = 1400,
) => ({
  height: Math.round((width * image.height) / image.width),
  src: transformedImageSrc(image.src, width),
  width,
});

export const albumSocialPreviewImage = (image: { src: string; width: number; height: number }) => {
  const params = new URLSearchParams({
    f: "jpeg",
    preview: "social",
    q: "82",
    w: String(albumSocialPreviewWidth),
  });

  return {
    height: Math.round((albumSocialPreviewWidth * image.height) / image.width),
    src: image.src.startsWith("/r2/") ? `${image.src}?${params.toString()}` : image.src,
    width: albumSocialPreviewWidth,
  };
};
