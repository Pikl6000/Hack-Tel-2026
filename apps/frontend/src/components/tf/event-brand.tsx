const HEX = /^#[0-9a-f]{6}$/i;
const DEFAULT = "#e20074";

/**
 * Re-tints the accent tokens for one event from its brandColor. Applied to
 * `:root` (so portaled Sheets/Dialogs and toasts match too), `.tf-brand`, and
 * nested light/dark theme islands (top bar, heroes, TV display). Telekom
 * magenta (the default) is left alone, so the hand-tuned token values stay as they are.
 */
export function EventBrandStyle({ color }: { color: string }) {
  if (!HEX.test(color) || color.toLowerCase() === DEFAULT) return null;
  const c = color.toLowerCase();
  const css = `
:root, [data-theme="light"], .tf-brand, .tf-brand [data-theme="light"] {
  --accent: ${c};
  --accent-hover: color-mix(in srgb, ${c} 86%, black);
  --accent-press: color-mix(in srgb, ${c} 72%, black);
  --accent-text: color-mix(in srgb, ${c} 78%, black);
  --accent-subtle: color-mix(in srgb, ${c} 10%, white);
  --accent-subtle-line: color-mix(in srgb, ${c} 35%, white);
  --glow-live: 0 0 16px color-mix(in srgb, ${c} 45%, transparent);
  --shadow-fab: 0 8px 24px color-mix(in srgb, ${c} 35%, transparent);
  --ring-mine: 0 0 0 4px color-mix(in srgb, ${c} 10%, transparent);
}
[data-theme="dark"], [data-theme="dark"] .tf-brand, .tf-brand [data-theme="dark"], .tf-brand[data-theme="dark"] {
  --accent: ${c};
  --accent-text: color-mix(in srgb, ${c} 55%, white);
  --accent-subtle: color-mix(in srgb, ${c} 18%, #0a0a0f);
  --accent-subtle-line: color-mix(in srgb, ${c} 40%, #0a0a0f);
  --glow-live: 0 0 16px color-mix(in srgb, ${c} 45%, transparent);
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]), :root:not([data-theme="light"]) .tf-brand {
    --accent: ${c};
    --accent-text: color-mix(in srgb, ${c} 55%, white);
    --accent-subtle: color-mix(in srgb, ${c} 18%, #0a0a0f);
    --accent-subtle-line: color-mix(in srgb, ${c} 40%, #0a0a0f);
    --glow-live: 0 0 16px color-mix(in srgb, ${c} 45%, transparent);
  }
}`;
  return <style>{css}</style>;
}
