"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Info, LayoutDashboard, LayoutGrid, LogOut, Menu, Ticket, Users } from "lucide-react";
import { LanguageSwitch, useT } from "@/components/i18n";
import { ThemeToggle } from "@/components/theme-toggle";
import { TopNav } from "@/components/nav-link";
import { cn } from "@/lib/utils";
import { initials } from "./track";

type Props = {
  base: string;
  eventName: string;
  /** Event logo; falls back to the event's initials. */
  logoUrl?: string;
  me: { name: string; role: string } | null;
};

/** Sticky TF top bar: logo slot + event name, desktop nav, ticket + account menu (or Sign in + "More" menu). */
export function TopBar({ base, eventName, logoUrl, me }: Props) {
  const path = usePathname();
  const logo = initials(eventName) || "TF";
  const onLogin = path.startsWith(`${base}/login`);
  const { t } = useT();

  return (
    // z-30: above page-level floating UI (e.g. the "Share a photo" FAB), so the open menu is never covered.
    <header className="tf-topbar z-30 print:hidden">
      <div className="tf-topbar__in">
        {/* Name comes from the visible event name + hidden " home" (WCAG 2.5.3: the visible text stays part of the name). */}
        <Link href={base} className="tf-logo min-w-0" title={eventName}>
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="" className="tf-logo__mark shrink-0 object-cover" />
          ) : (
            <span className="tf-logo__mark shrink-0" aria-hidden>{logo}</span>
          )}
          <span className="truncate">{eventName}</span>
          <span className="sr-only"> {t("top.home")}</span>
        </Link>
        <TopNav base={base} />
        <div className="tf-topbar__actions shrink-0">
          {me ? (
            <>
              <Link href={`${base}/my`} className="tf-iconbtn tf-iconbtn--labelled" aria-label={t("top.myTicket")}>
                <Ticket aria-hidden />
                <span className="tf-iconbtn__label">{t("top.myTicket")}</span>
              </Link>
              {/* Icon only where the bar has room; below that the switch lives in the menu. */}
              <ThemeToggle className="hidden min-[1100px]:inline-flex" />
              <LanguageSwitch className="hidden min-[900px]:inline-flex" />
              <SiteMenu base={base} me={me} />
            </>
          ) : (
            <>
              {!onLogin && (
                <Link href={`${base}/login`} className="tf-btn tf-btn--primary">
                  {t("top.signIn")}
                </Link>
              )}
              {/* Icon only where the bar has room; below that the switch lives in the menu. */}
              <ThemeToggle className="hidden min-[1100px]:inline-flex" />
              <LanguageSwitch className="hidden min-[900px]:inline-flex" />
              <SiteMenu base={base} me={null} />
            </>
          )}
        </div>
      </div>
    </header>
  );
}

/**
 * Secondary destinations (Speakers, Practical info, Organizer) and Sign out.
 * Signed in: the avatar opens it. Signed out: a "More" icon button, so the
 * public pages stay reachable without an account.
 */
function SiteMenu({ base, me }: { base: string; me: { name: string; role: string } | null }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  const path = usePathname();

  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onMouse = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("mousedown", onMouse);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onMouse);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const { t } = useT();
  const item = "flex min-h-11 items-center gap-3 rounded-[10px] px-3 text-[15px] font-semibold text-tf-text hover:bg-tf-sunken [&_svg]:size-[18px] [&_svg]:text-tf-text-2";

  return (
    <div ref={ref} className="relative">
      {me ? (
        <button
          ref={triggerRef}
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="flex size-11 items-center justify-center rounded-full"
        >
          {/* The visible initials start the accessible name ("JH, account: Jana Horváthová"), WCAG 2.5.3. */}
          <span className="tf-avatar tf-avatar--me">{initials(me.name)}</span>
          <span className="sr-only">, {t("top.account")}: {me.name}</span>
        </button>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          aria-label={t("top.more")}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="tf-iconbtn"
        >
          <Menu aria-hidden />
        </button>
      )}
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-[52px] z-40 w-64 rounded-[16px] border border-tf-line bg-tf-surface p-2 text-tf-text"
          style={{ boxShadow: "var(--shadow-toast)" }}
        >
          {me && (
            <div className="px-3 pt-2 pb-3">
              <p className="font-bold">{me.name}</p>
              <p className="text-[13px] text-tf-text-3">{me.role === "organizer" ? t("top.role.organizer") : t("top.role.attendee")}</p>
            </div>
          )}
          <div className={cn(me && "border-t border-tf-line pt-2")}>
            {me?.role === "organizer" && (
              <Link role="menuitem" href={`${base}/admin`} className={item}>
                <LayoutDashboard aria-hidden /> {t("top.organizer")}
              </Link>
            )}
            <Link role="menuitem" href={`${base}/speakers`} className={item}>
              <Users aria-hidden /> {t("top.speakers")}
            </Link>
            <Link role="menuitem" href={`${base}/info`} className={item}>
              <Info aria-hidden /> {t("top.info")}
            </Link>
            {/* Way out of this event to the list of all events (the logo only goes to this event's home). */}
            <Link role="menuitem" href="/" className={item}>
              <LayoutGrid aria-hidden /> {t("top.allEvents")}
            </Link>
            <LanguageSwitch variant="menu" className={cn(item, "w-full")} onSwitched={() => setOpen(false)} />
            <ThemeToggle variant="menu" className={cn(item, "w-full")} onSwitched={() => setOpen(false)} />
            {me && (
              <button
                role="menuitem"
                type="button"
                className={cn(item, "w-full")}
                onClick={async () => {
                  await fetch("/api/auth/logout", { method: "POST" });
                  setOpen(false);
                  router.refresh();
                }}
              >
                <LogOut aria-hidden /> {t("top.signOut")}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
