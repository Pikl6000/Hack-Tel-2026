/** Colour theme of the whole app. Stored in a cookie; without one the OS setting decides. */
export type Theme = "light" | "dark";
export const THEME_COOKIE = "ba_theme";

export function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark";
}

/**
 * Runs in <head> before first paint. The saved choice (cookie) wins, also over a
 * data-theme baked into a page the service worker saved earlier; with no choice,
 * follow the OS (prefers-color-scheme), so a dark-mode phone never flashes white.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var d=document.documentElement;var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=(light|dark)(?:;|$)/);if(m){d.dataset.theme=m[1]}else if(d.dataset.theme!=="light"&&d.dataset.theme!=="dark"){d.dataset.theme=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}}catch(e){}})();`;
