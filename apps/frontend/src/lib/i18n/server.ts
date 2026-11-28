import "server-only";
import { cookies, headers } from "next/headers";
import { LOCALE_COOKIE, pickLocale, translator, type Locale, type Translator } from "./index";

/** Locale of the current request (cookie, then Accept-Language). */
export async function getLocale(): Promise<Locale> {
  const [cookieStore, headerList] = await Promise.all([cookies(), headers()]);
  return pickLocale(cookieStore.get(LOCALE_COOKIE)?.value, headerList.get("accept-language"));
}

/** Translator for server components: `const { t, tn, locale } = await getT();` */
export async function getT(): Promise<Translator> {
  return translator(await getLocale());
}
