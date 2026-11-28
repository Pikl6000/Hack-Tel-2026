import type { Metadata, Viewport } from "next";
import { I18nProvider } from "@/components/i18n";
import { OfflineSupport } from "@/components/offline-support";
import { getLocale } from "@/lib/i18n/server";
import { getTheme } from "@/lib/theme-server";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";
import { Toaster } from "@/components/ui/sonner";
// Inter ships with the app (fontsource, SIL OFL): no Google Fonts download at build time or offline.
import "@fontsource-variable/inter/wght.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Beyond the Agenda",
  applicationName: "Beyond the Agenda",
  appleWebApp: { capable: true, title: "Agenda", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
  description: "Your event companion — agenda, live updates and memories. No app download.",
};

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
      </head>
      <body className="tf">
        <I18nProvider locale={locale}>
          <OfflineSupport />
          {children}
          <Toaster position="top-center" />
        </I18nProvider>
      </body>
    </html>
  );
}
