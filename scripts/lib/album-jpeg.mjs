import sharp from "sharp";
import { fullscreenWidth, preGeneratedImageWidths } from "../../shared/images/variants.ts";

// Cloudflare Images accepts at most 20 MB per binding input.
export const jpegWidthsFor = (bytes) =>
  bytes >= 20_000_000 ? [...preGeneratedImageWidths, fullscreenWidth] : preGeneratedImageWidths;

export const writeJpegVariant = (source, width, destination) => {
  const fullscreen = width === fullscreenWidth;
  return sharp(source)
    .rotate()
    .resize(width, fullscreen ? undefined : width, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: fullscreen ? 84 : 82, mozjpeg: true })
    .toFile(destination);
};
