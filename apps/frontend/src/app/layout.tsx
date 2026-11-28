import type { Metadata, Viewport } from "next";
import { OfflineSupport } from "@/components/offline-support";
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

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="tf">
        <OfflineSupport />
        {children}
        <Toaster position="top-center" />
      </body>
    </html>
  );
}
