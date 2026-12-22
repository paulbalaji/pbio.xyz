export const preGeneratedImageWidths = [480, 900, 1400] as const;
export const preGeneratedModernImageWidths = [480, 900, 1400] as const;
export const fullscreenWidth = 2200;
export const albumSocialPreviewWidth = 900;
// Continue accepting the former 720px rung for already-open/cached HTML, but do not advertise or
// pre-generate it for new pages. This preserves compatibility without fragmenting the active cache.
export const imageWidths = [480, 720, 900, 1400, fullscreenWidth] as const;
export type ImageWidth = (typeof imageWidths)[number];

export const isAllowedImageWidth = (width: number): width is ImageWidth =>
  imageWidths.includes(width as ImageWidth);
