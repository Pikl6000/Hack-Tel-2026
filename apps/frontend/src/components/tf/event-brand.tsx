const HEX = /^#[0-9a-f]{6}$/i;
const DEFAULT = "#e20074";

/**
 * Re-tints the accent tokens for one event from its brandColor. Scoped to
 * `.tf-brand` and also to nested light/dark theme islands (top bar, heroes),
 * which otherwise reset --accent. Telekom magenta (the default) is left alone,
 * so the hand-tuned token values stay as they are.
 */
export function EventBrandStyle({ color }: { color: string }) {
  if (!HEX.test(color) || color.toLowerCase() === DEFAULT) return null;
  const c = color.toLowerCase();
  const css = `
.tf-brand, .tf-brand [data-theme="light"] {
  --accent: ${c};
  --accent-hover: color-mix(in srgb, ${c} 86%, black);
  --accent-press: color-mix(in srgb, ${c} 72%, black);
  --accent-text: color-mix(in srgb, ${c} 78%, black);
  --accent-subtle: color-mix(in srgb, ${c} 10%, white);
  --accent-subtle-line: color-mix(in srgb, ${c} 35%, white);
}
[data-theme="dark"] .tf-brand, .tf-brand [data-theme="dark"], .tf-brand[data-theme="dark"] {
  --accent: ${c};
  --accent-text: color-mix(in srgb, ${c} 55%, white);
  --accent-subtle: color-mix(in srgb, ${c} 18%, #0a0a0f);
  --accent-subtle-line: color-mix(in srgb, ${c} 40%, #0a0a0f);
}`;
  return <style>{css}</style>;
}
