import sharp from "sharp";

/** Longest edge of a stored photo; the client already downscales to this. */
export const PHOTO_MAX_EDGE = 1600;
/** Longest edge of a gallery thumbnail (2 columns on a 3x phone, 4 on desktop). */
export const THUMB_MAX_EDGE = 640;
export const WEBP = "image/webp";
export type AllowedImageMime = "image/jpeg" | "image/png" | "image/webp";
/** 50 Mpx is above any phone camera and caps memory for a crafted small PNG (sharp's default is ~268 Mpx). */
const INPUT = { failOn: "error", limitInputPixels: 50_000_000 } as const;

/**
 * Inspect the file's magic bytes to verify it is really JPEG, PNG or WebP,
 * independent of the client-supplied Content-Type header (#29).
 */
export function detectImageType(buf: Buffer): AllowedImageMime | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }
  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

/**
 * Re-encodes an uploaded image as WebP: rotated by its EXIF orientation, EXIF/GPS dropped
 * (sharp keeps no metadata unless asked) but the ICC profile kept, so Display P3 photos
 * from iPhones keep their colours; at most PHOTO_MAX_EDGE px.
 * failOn "error" tolerates the harmless libjpeg warnings of many phone JPEGs.
 * Throws when the bytes are not a decodable image, whatever the Content-Type said.
 */
export async function toWebpPhoto(input: Buffer): Promise<Buffer> {
  return sharp(input, INPUT)
    .rotate()
    .resize({ width: PHOTO_MAX_EDGE, height: PHOTO_MAX_EDGE, fit: "inside", withoutEnlargement: true })
    .keepIccProfile()
    .webp({ quality: 80 })
    .toBuffer();
}

/** Small WebP preview for the gallery grid. */
export async function toWebpThumb(input: Buffer): Promise<Buffer> {
  return sharp(input, INPUT)
    .rotate()
    .resize({ width: THUMB_MAX_EDGE, height: THUMB_MAX_EDGE, fit: "inside", withoutEnlargement: true })
    .keepIccProfile()
    .webp({ quality: 70 })
    .toBuffer();
}
