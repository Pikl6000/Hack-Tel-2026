/** Target chunk size in characters. bge-m3 handles much more; small chunks keep answers precise. */
const CHUNK_CHARS = 1200;

/**
 * Splits slide text ("[Slide 1] ... [Slide 2] ...") into chunks of whole slides.
 * Text without slide markers is split on paragraphs.
 */
export function chunkText(text: string, max = CHUNK_CHARS): string[] {
  const parts = text.includes("[Slide ")
    ? text.split(/(?=\[Slide \d+\])/)
    : text.split(/\n{2,}/);
  const chunks: string[] = [];
  let current = "";
  for (const raw of parts) {
    const part = raw.trim();
    if (!part) continue;
    if (current && current.length + part.length + 1 > max) {
      chunks.push(current);
      current = "";
    }
    // A single very long slide is cut hard so no chunk grows without bound.
    for (let i = 0; i < part.length; i += max) {
      const piece = part.slice(i, i + max);
      if (current && current.length + piece.length + 1 > max) {
        chunks.push(current);
        current = "";
      }
      current = current ? `${current}\n${piece}` : piece;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}
