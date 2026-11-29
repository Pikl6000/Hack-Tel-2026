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
  // Highest q first ("sk;q=0.5, en;q=0.9" prefers English); equal q keeps the header order.
  const langs = (acceptLanguage ?? "")
    .split(",")
    .map((part, index) => {
      const [tag, ...params] = part.split(";").map((x) => x.trim());
      const q = Number(params.find((p) => p.startsWith("q="))?.slice(2) ?? "1");
      return { lang: tag.toLowerCase().slice(0, 2), q: Number.isNaN(q) ? 0 : q, index };
    })
    .filter((entry) => entry.lang && entry.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index)
    .map((entry) => entry.lang);
  for (const lang of langs) {
    if (lang === "sk" || lang === "cs") return "sk";
    if (lang === "en") return "en";
  }
  return DEFAULT_LOCALE;
}

type Vars = Record<string, string | number>;

/** Base names of plural keys, e.g. "home.inDays" for "home.inDays_one" / "_few" / "_other". */
export type PluralKey = MessageKey extends infer K ? (K extends `${infer Base}_other` ? Base : never) : never;

const fill = (text: string, vars?: Vars) =>
  vars ? text.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match)) : text;

export type Translator = {
  locale: Locale;
  /** BCP 47 tag for Intl formatters. */
  intl: string;
  t: (key: MessageKey, vars?: Vars) => string;
  /** Plural: `tn("agenda.sessions", 3)` reads "agenda.sessions_few" in Slovak, "…_other" in English. `{n}` is filled in. */
  tn: (key: PluralKey, n: number, vars?: Vars) => string;
};

export function translator(locale: Locale): Translator {
  const dict = DICTS[locale];
  const rules = new Intl.PluralRules(locale);
  const t = (key: MessageKey, vars?: Vars) => fill(dict[key] ?? en[key] ?? key, vars);
  const tn = (key: PluralKey, n: number, vars?: Vars) => {
    const category = rules.select(n);
    const pick = (k: string) => (dict as Record<string, string>)[k];
    const text = pick(`${key}_${category}`) ?? pick(`${key}_other`) ?? key;
    return fill(text, { n, ...vars });
  };
  return { locale, intl: locale === "sk" ? "sk-SK" : "en-GB", t, tn };
}

/**
 * Room floor from event data ("Ground floor", "Floor 2", "Floor 1 (entrance)") in the UI language.
 * Anything else is shown as the organizer wrote it.
 */
export function floorName({ t }: Translator, floor?: string): string {
  const value = floor?.trim();
  if (!value) return "";
  const ground = value.match(/^ground floor(?:\s*\(([^)]+)\))?$/i);
  if (ground) {
    const note = ground[1]?.trim();
    const translatedNote = note && /^entrance$/i.test(note) ? t("info.entrance") : note;
    return translatedNote ? `${t("info.ground")} (${translatedNote})` : t("info.ground");
  }
  const match = value.match(/^floor (\d+)(?:\s*\(([^)]+)\))?$/i);
  if (!match) return value;
  const n = Number(match[1]);
  const note = match[2]?.trim();
  const translatedNote = note && /^entrance$/i.test(note) ? t("info.entrance") : note;
  const base =
    n === 0
      ? t("info.ground")
      : t("info.floor", {
          n,
          suffix: n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th",
        });
  return translatedNote ? `${base} (${translatedNote})` : base;
}

/** Numeric sort key for room floor labels: Ground/0 < Floor 1 < Floor 2 < ... < custom < empty. */
export function floorOrder(floor?: string): number {
  const value = floor?.trim();
  if (!value) return Number.POSITIVE_INFINITY;
  if (/^ground floor\b/i.test(value)) return 0;
  const match = value.match(/^floor (-?\d+)\b/i) ?? value.match(/^(-?\d+)(?:st|nd|rd|th|\.)?\s*(?:floor|poschod)/i);
  if (match) return Number(match[1]);
  return 10_000;
}

export type { MessageKey };
