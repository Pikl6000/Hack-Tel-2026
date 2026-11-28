/** Colour theme of the whole app. Stored in a cookie; without one the OS setting decides. */
export type Theme = "light" | "dark";
export const THEME_COOKIE = "ba_theme";

export function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark";
}

/**
 * Runs in <head> before first paint: with no saved choice, follow the OS
 * (prefers-color-scheme), so a dark-mode phone never flashes a white page.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var d=document.documentElement;if(d.dataset.theme!=="light"&&d.dataset.theme!=="dark"){d.dataset.theme=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}}catch(e){}})();`;
