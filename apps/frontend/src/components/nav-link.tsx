"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Clock, House, Image as ImageIcon, Radio } from "lucide-react";

export type NavKey = "home" | "agenda" | "now" | "my" | "gallery";

const ITEMS: { key: NavKey; label: string; icon: React.ComponentType }[] = [
  { key: "home", label: "Home", icon: House },
  { key: "agenda", label: "Agenda", icon: CalendarDays },
  { key: "now", label: "Now", icon: Radio },
  { key: "my", label: "My day", icon: Clock },
  { key: "gallery", label: "Photos", icon: ImageIcon },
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
  return (
    <nav className="tf-topbar__nav" aria-label="Main">
      {ITEMS.map((i) => (
        <Link key={i.key} href={href(base, i.key)} aria-current={active === i.key ? "page" : undefined}>
          {i.label}
        </Link>
      ))}
    </nav>
  );
}

/** Phone bottom tab bar (hidden from 900 px). */
export function BottomNav({ base }: { base: string }) {
  const active = activeTab(usePathname(), base);
  return (
    <nav
      className="tf-bottomnav tf-bottomnav--auto fixed inset-x-0 bottom-0 z-30 box-content pb-[env(safe-area-inset-bottom)] print:hidden"
      aria-label="Main"
    >
      {ITEMS.map(({ key, label, icon: Icon }) => (
        <Link key={key} href={href(base, key)} aria-current={active === key ? "page" : undefined}>
          <span className="tf-bottomnav__icon">
            <Icon aria-hidden />
          </span>
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  );
}
