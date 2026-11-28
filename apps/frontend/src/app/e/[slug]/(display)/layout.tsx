import { Inter } from "next/font/google";
import styles from "./display/display.module.css";

const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-display-inter" });

export default function DisplayLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${styles.viewport} ${inter.variable}`} data-theme="dark">
      {children}
    </div>
  );
}
