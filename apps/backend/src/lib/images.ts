import sharp from "sharp";

/** Longest edge of a stored photo; the client already downscales to this. */
export const PHOTO_MAX_EDGE = 1600;
/** Longest edge of a gallery thumbnail (2 columns on a 3x phone, 4 on desktop). */
export const THUMB_MAX_EDGE = 640;
export const WEBP = "image/webp";

/**
 * Re-encodes an uploaded image as WebP: rotated by its EXIF orientation, EXIF/GPS dropped
 * (sharp keeps no metadata unless asked), at most PHOTO_MAX_EDGE px.
 * Throws when the bytes are not a decodable image, whatever the Content-Type said.
 */
export async function toWebpPhoto(input: Buffer): Promise<Buffer> {
  return sharp(input, { failOn: "error" })
    .rotate()
    .resize({ width: PHOTO_MAX_EDGE, height: PHOTO_MAX_EDGE, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
}

/** Small WebP preview for the gallery grid. */
export async function toWebpThumb(input: Buffer): Promise<Buffer> {
  return sharp(input)
    .rotate()
    .resize({ width: THUMB_MAX_EDGE, height: THUMB_MAX_EDGE, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 70 })
    .toBuffer();
}
