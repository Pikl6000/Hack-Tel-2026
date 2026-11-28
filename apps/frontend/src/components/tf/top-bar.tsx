"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Info, LayoutDashboard, LogOut, Menu, Ticket, Users } from "lucide-react";
import { TopNav } from "@/components/nav-link";
import { cn } from "@/lib/utils";
import { initials } from "./track";

/** Pages that open with a dark hero get the dark top bar. */
function isHeroPage(path: string, base: string) {
  const rest = path.slice(base.length);
  return rest === "" || rest === "/" || rest.startsWith("/sessions/") || rest.startsWith("/info") || rest.startsWith("/login");
}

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
  const dark = isHeroPage(path, base);
  const logo = initials(eventName) || "TF";
  const onLogin = path.startsWith(`${base}/login`);

  return (
    // z-30: above page-level floating UI (e.g. the "Share a photo" FAB), so the open menu is never covered.
    <header className="tf-topbar z-30 print:hidden" data-theme={dark ? "dark" : "light"}>
      <div className="tf-topbar__in">
        {/* Name comes from the visible event name + hidden " home" (WCAG 2.5.3: the visible text stays part of the name). */}
        <Link href={base} className="tf-logo">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="" className="tf-logo__mark object-cover" />
          ) : (
            <span className="tf-logo__mark" aria-hidden>{logo}</span>
          )}
          <span>{eventName}</span>
          <span className="sr-only"> home</span>
        </Link>
        <TopNav base={base} />
        <div className="tf-topbar__actions">
          {me ? (
            <>
              <Link href={`${base}/my`} className="tf-iconbtn tf-iconbtn--labelled" aria-label="My ticket">
                <Ticket aria-hidden />
                <span className="tf-iconbtn__label">My ticket</span>
              </Link>
              <SiteMenu base={base} me={me} />
            </>
          ) : (
            <>
              {!onLogin && (
                <Link href={`${base}/login`} className="tf-btn tf-btn--primary">
                  Sign in
                </Link>
              )}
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
          <span className="sr-only">, account: {me.name}</span>
        </button>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          aria-label="More"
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
          data-theme="light"
          className="absolute right-0 top-[52px] z-40 w-64 rounded-[16px] border border-tf-line bg-tf-surface p-2 text-tf-text"
          style={{ boxShadow: "var(--shadow-toast)" }}
        >
          {me && (
            <div className="px-3 pt-2 pb-3">
              <p className="font-bold">{me.name}</p>
              <p className="text-[13px] text-tf-text-3">{me.role === "organizer" ? "Organizer" : "Attendee"}</p>
            </div>
          )}
          <div className={cn(me && "border-t border-tf-line pt-2")}>
            {me?.role === "organizer" && (
              <Link role="menuitem" href={`${base}/admin`} className={item}>
                <LayoutDashboard aria-hidden /> Organizer
              </Link>
            )}
            <Link role="menuitem" href={`${base}/speakers`} className={item}>
              <Users aria-hidden /> Speakers
            </Link>
            <Link role="menuitem" href={`${base}/info`} className={item}>
              <Info aria-hidden /> Practical info
            </Link>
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
                <LogOut aria-hidden /> Sign out
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
