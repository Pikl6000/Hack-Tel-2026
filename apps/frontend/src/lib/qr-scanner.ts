import jsQR from "jsqr";
import { formatTicketCode, parseTicketCode, type ParsedTicketCode } from "@hacktel/shared";

export { formatTicketCode, parseTicketCode, type ParsedTicketCode };

type BarcodeDetectorResult = { rawValue?: string };
type BarcodeDetectorInstance = {
  detect(source: ImageBitmapSource): Promise<BarcodeDetectorResult[]>;
};
type BarcodeDetectorConstructor = new (options?: { formats?: string[] }) => BarcodeDetectorInstance;

declare global {
  interface Window {
    BarcodeDetector?: BarcodeDetectorConstructor;
  }
}

let cachedDetector: BarcodeDetectorInstance | null | undefined;

function getBarcodeDetector(): BarcodeDetectorInstance | null {
  if (cachedDetector !== undefined) return cachedDetector;
  if (typeof window !== "undefined" && typeof window.BarcodeDetector === "function") {
    try {
      cachedDetector = new window.BarcodeDetector({ formats: ["qr_code"] });
      return cachedDetector;
    } catch {
      cachedDetector = null;
      return null;
    }
  }
  cachedDetector = null;
  return null;
}

export async function decodeQrFromCanvas(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
): Promise<string | null> {
  const detector = getBarcodeDetector();
  if (detector) {
    try {
      const results = await detector.detect(canvas);
      const raw = results.find((r) => typeof r.rawValue === "string" && r.rawValue.trim())?.rawValue?.trim();
      if (raw) return raw;
    } catch {
      // Fall back to jsQR if BarcodeDetector fails on this browser/source.
    }
  }

  const { width, height } = canvas;
  if (!width || !height) return null;
  const imageData = ctx.getImageData(0, 0, width, height);
  const code = jsQR(imageData.data, width, height, { inversionAttempts: "attemptBoth" });
  return code?.data?.trim() || null;
}

export async function decodeQrFromVideo(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
): Promise<string | null> {
  if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
    return null;
  }

  // Cap processing dimensions so mobile cameras decode smoothly without excess CPU.
  const maxSide = 960;
  const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
  const width = Math.max(1, Math.round(video.videoWidth * scale));
  const height = Math.max(1, Math.round(video.videoHeight * scale));

  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  ctx.drawImage(video, 0, 0, width, height);

  return decodeQrFromCanvas(canvas, ctx);
}

export async function decodeQrFromFile(file: File): Promise<string | null> {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  const maxSide = 1600;

  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file);
    try {
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return await decodeQrFromCanvas(canvas, ctx);
    } finally {
      bitmap.close();
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not read image"));
      el.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await decodeQrFromCanvas(canvas, ctx);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function validateTicketForEvent(
  raw: string,
  expectedSlug: string,
): { ok: true; ticket: string; parsed: Exclude<ParsedTicketCode, { kind: "invalid" }> } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return { ok: false, error: "That looks like a URL, not an attendee ticket QR (TF:<slug>:<id>)." };
  }
  const parsed = parseTicketCode(trimmed);
  if (parsed.kind === "invalid") {
    return { ok: false, error: "Invalid ticket QR code. Expected TF:<event>:<id>, attendee ID, or e-mail." };
  }
  if (parsed.kind === "ticket" && parsed.eventSlug.toLowerCase() !== expectedSlug.toLowerCase()) {
    return { ok: false, error: `This ticket is for "${parsed.eventSlug}", not "${expectedSlug}".` };
  }
  return { ok: true, ticket: trimmed, parsed };
}
