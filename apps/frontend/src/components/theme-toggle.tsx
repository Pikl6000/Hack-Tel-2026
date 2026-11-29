"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { useT } from "@/components/i18n";
import { THEME_COOKIE, isTheme, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

function currentTheme(): Theme {
  const value = document.documentElement.dataset.theme;
  if (isTheme(value)) return value;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/**
 * Light / dark switch. Pure CSS: it flips `data-theme` on <html> (all colours are
 * tokens) and remembers the choice in a cookie, so the server renders it next time.
 */
export function ThemeToggle({ className, variant = "icon", onSwitched }: { className?: string; variant?: "icon" | "menu"; onSwitched?: () => void }) {
  const { t } = useT();
  // Unknown on the server (the OS decides in the browser); settle after mount.
  const [theme, setTheme] = useState<Theme | null>(null);
  useEffect(() => setTheme(currentTheme()), []);

  const target: Theme = theme === "dark" ? "light" : "dark";
  const label = target === "dark" ? t("theme.dark") : t("theme.light");
  const onClick = () => {
    document.documentElement.dataset.theme = target;
    document.cookie = `${THEME_COOKIE}=${target}; path=/; max-age=31536000; samesite=lax`;
    setTheme(target);
    onSwitched?.();
  };
  const Icon = target === "dark" ? Moon : Sun;

  if (variant === "menu")
    return (
      <button type="button" role="menuitem" onClick={onClick} className={className}>
        <Icon aria-hidden /> {label}
      </button>
    );

  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className={cn("tf-iconbtn", className)}>
      {/* Before mount the icon is a neutral placeholder size, so the bar does not jump. */}
      {theme ? <Icon aria-hidden /> : <span className="size-5" aria-hidden />}
    </button>
  );
}
