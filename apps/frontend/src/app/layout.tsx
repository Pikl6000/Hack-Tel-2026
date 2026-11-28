import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin", "latin-ext"], weight: ["400", "500", "600", "700", "800"] });

export const metadata: Metadata = {
  title: "Beyond the Agenda",
  description: "Your event companion — agenda, live updates and memories. No app download.",
};

export const viewport: Viewport = {
  themeColor: "#e20074",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="tf">
        {children}
        <Toaster position="top-center" />
      </body>
    </html>
  );
}
