"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Clock, House, Image as ImageIcon, Radio } from "lucide-react";
import { useT } from "@/components/i18n";
import type { MessageKey } from "@/lib/i18n";

export type NavKey = "home" | "agenda" | "now" | "my" | "gallery";

const ITEMS: { key: NavKey; label: MessageKey; icon: React.ComponentType }[] = [
  { key: "home", label: "nav.home", icon: House },
  { key: "agenda", label: "nav.agenda", icon: CalendarDays },
  { key: "now", label: "nav.now", icon: Radio },
  { key: "my", label: "nav.my", icon: Clock },
  { key: "gallery", label: "nav.gallery", icon: ImageIcon },
];

/** Which of the five tabs a path belongs to. Session detail and speakers live under Agenda. */
export function activeTab(path: string, base: string): NavKey | null {
  const rest = path.slice(base.length);
  if (rest === "" || rest === "/") return "home";
  if (rest.startsWith("/agenda") || rest.startsWith("/sessions") || rest.startsWith("/speakers")) return "agenda";
  if (rest.startsWith("/now")) return "now";
  if (rest.startsWith("/my")) return "my";
  if (rest.startsWith("/gallery")) return "gallery";
  return null;
}

const href = (base: string, key: NavKey) => (key === "home" ? base : `${base}/${key}`);

/** Desktop nav inside the top bar (visible from 900 px). Active item has the accent underline. */
export function TopNav({ base }: { base: string }) {
  const active = activeTab(usePathname(), base);
  const { t } = useT();
  return (
    <nav className="tf-topbar__nav" aria-label={t("nav.main")}>
      {ITEMS.map((i) => (
        <Link key={i.key} href={href(base, i.key)} aria-current={active === i.key ? "page" : undefined}>
          {t(i.label)}
        </Link>
      ))}
    </nav>
  );
}

/** Phone bottom tab bar (hidden from 900 px). */
export function BottomNav({ base }: { base: string }) {
  const active = activeTab(usePathname(), base);
  const { t } = useT();
  return (
    <nav
      className="tf-bottomnav tf-bottomnav--auto fixed inset-x-0 bottom-0 z-30 box-content pb-[env(safe-area-inset-bottom)] print:hidden"
      aria-label={t("nav.main")}
    >
      {ITEMS.map(({ key, label, icon: Icon }) => (
        <Link key={key} href={href(base, key)} aria-current={active === key ? "page" : undefined}>
          <span className="tf-bottomnav__icon">
            <Icon aria-hidden />
          </span>
          <span>{t(label)}</span>
        </Link>
      ))}
    </nav>
  );
}
