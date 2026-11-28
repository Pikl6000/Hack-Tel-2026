"use client";

import { createContext, useContext, useMemo, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Languages } from "lucide-react";
import { LOCALE_COOKIE, translator, type Locale, type Translator } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const I18nContext = createContext<Locale>("en");

/** Set in the root layout with the request's locale, so client components translate the same way as the server. */
export function I18nProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <I18nContext.Provider value={locale}>{children}</I18nContext.Provider>;
}

/** Translator for client components: `const { t, tn, locale } = useT();` */
export function useT(): Translator {
  const locale = useContext(I18nContext);
  return useMemo(() => translator(locale), [locale]);
}

/**
 * Language switch: a compact "SK"/"EN" button in the desktop top bar, or a menu item ("Slovenčina")
 * in the account / More menu on phones. Remembers the choice for a year in the `ba_lang` cookie.
 */
export function LanguageSwitch({ className, variant = "icon", onSwitched }: { className?: string; variant?: "icon" | "menu"; onSwitched?: () => void }) {
  const { t, locale } = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const target: Locale = locale === "sk" ? "en" : "sk";
  const onClick = () => {
    const secure = location.protocol === "https:" ? "; secure" : "";
    document.cookie = `${LOCALE_COOKIE}=${target}; path=/; max-age=31536000; samesite=lax${secure}`;
    onSwitched?.();
    startTransition(() => router.refresh());
  };

  if (variant === "menu")
    return (
      <button type="button" role="menuitem" lang={target} disabled={pending} onClick={onClick} className={className}>
        <Languages aria-hidden /> {t("lang.switchTo")}
      </button>
    );

  return (
    <button
      type="button"
      lang={target}
      disabled={pending}
      onClick={onClick}
      className={cn("tf-iconbtn text-[13px] font-extrabold tracking-[0.04em] disabled:opacity-60", className)}
    >
      {target.toUpperCase()}
      <span className="sr-only"> – {t("lang.switchTo")}</span>
    </button>
  );
}
