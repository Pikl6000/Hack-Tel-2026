import type { Metadata, Viewport } from "next";
import { I18nProvider } from "@/components/i18n";
import { OfflineSupport } from "@/components/offline-support";
import { getLocale } from "@/lib/i18n/server";
import { getTheme } from "@/lib/theme-server";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";
import { EARLY_CLICK_SCRIPT } from "@/lib/early-clicks";
import { EarlyClicks } from "@/components/early-clicks";
import { Toaster } from "@/components/ui/sonner";
// Inter ships with the app (fontsource, SIL OFL): no Google Fonts download at build time or offline.
import "@fontsource-variable/inter/wght.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Eventy",
  applicationName: "Eventy",
  appleWebApp: { capable: true, title: "Eventy", statusBarStyle: "default" },
  icons: { icon: { url: "/icon.svg", type: "image/svg+xml" }, apple: "/icons/apple-touch-icon.png" },
  description: "Your event companion — agenda, live updates and memories. No app download.",
};

const TOAST_TOP = "calc(var(--topbar-height) + 8px)";

export const viewport: Viewport = {
  themeColor: "#e20074",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [locale, theme] = await Promise.all([getLocale(), getTheme()]);
  return (
    // Without a saved theme the boot script sets data-theme from the OS before paint.
    <html lang={locale} data-theme={theme ?? undefined} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        {/* Holds a tap made before hydration and replays it once React is ready (#76). */}
        <script dangerouslySetInnerHTML={{ __html: EARLY_CLICK_SCRIPT }} />
      </head>
      <body className="tf">
        <I18nProvider locale={locale}>
          <EarlyClicks />
          <OfflineSupport />
          {children}
          {/* Below the sticky top bar, so a toast never sits on top of its links and buttons (#76). */}
          <Toaster position="top-center" offset={{ top: TOAST_TOP }} mobileOffset={{ top: TOAST_TOP }} />
        </I18nProvider>
      </body>
    </html>
  );
}
