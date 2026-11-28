import { en, sk, type MessageKey } from "./messages";

/**
 * Tiny i18n for the attendee UI (#11). Event content (titles, descriptions) stays as the
 * organizer wrote it; only the app's own texts are translated.
 *
 * - Locale comes from the `ba_lang` cookie, otherwise from Accept-Language (sk/cs → sk), otherwise en.
 * - Server components: `getT()` from "@/lib/i18n/server". Client components: `useT()` from "@/components/i18n".
 * - Placeholders: "{name}". Plurals: keys ending in `_one` / `_few` / `_other`, picked with `tn()`.
 */
export type Locale = "en" | "sk";
export const LOCALES: readonly Locale[] = ["en", "sk"];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "ba_lang";

const DICTS: Record<Locale, Record<MessageKey, string>> = { en, sk };

export function normalizeLocale(value?: string | null): Locale | null {
  const v = value?.trim().toLowerCase();
  return v === "en" || v === "sk" ? v : null;
}

/** Cookie first, then the browser's languages (Slovak and Czech speakers get Slovak). */
export function pickLocale(cookie?: string | null, acceptLanguage?: string | null): Locale {
  const fromCookie = normalizeLocale(cookie);
  if (fromCookie) return fromCookie;
  const langs = (acceptLanguage ?? "")
    .split(",")
    .map((part) => part.split(";")[0].trim().toLowerCase().slice(0, 2))
    .filter(Boolean);
  for (const lang of langs) {
    if (lang === "sk" || lang === "cs") return "sk";
    if (lang === "en") return "en";
  }
  return DEFAULT_LOCALE;
}

type Vars = Record<string, string | number>;

const fill = (text: string, vars?: Vars) =>
  vars ? text.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match)) : text;

export type Translator = {
  locale: Locale;
  /** BCP 47 tag for Intl formatters. */
  intl: string;
  t: (key: MessageKey, vars?: Vars) => string;
  /** Plural: `tn("agenda.sessions", 3)` reads "agenda.sessions_few" in Slovak, "…_other" in English. `{n}` is filled in. */
  tn: (key: string, n: number, vars?: Vars) => string;
};

export function translator(locale: Locale): Translator {
  const dict = DICTS[locale];
  const rules = new Intl.PluralRules(locale);
  const t = (key: MessageKey, vars?: Vars) => fill(dict[key] ?? en[key] ?? key, vars);
  const tn = (key: string, n: number, vars?: Vars) => {
    const category = rules.select(n);
    const pick = (k: string) => (dict as Record<string, string>)[k];
    const text = pick(`${key}_${category}`) ?? pick(`${key}_other`) ?? key;
    return fill(text, { n, ...vars });
  };
  return { locale, intl: locale === "sk" ? "sk-SK" : "en-GB", t, tn };
}

export type { MessageKey };
