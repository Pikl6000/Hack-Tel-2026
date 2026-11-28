"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Info, LayoutDashboard, LogOut, Ticket, Users } from "lucide-react";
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
  me: { name: string; role: string } | null;
};

/** Sticky TF top bar: logo slot + event name, desktop nav, ticket + avatar menu (or Sign in). */
export function TopBar({ base, eventName, me }: Props) {
  const path = usePathname();
  const dark = isHeroPage(path, base);
  const logo = initials(eventName) || "TF";

  return (
    <header className="tf-topbar" data-theme={dark ? "dark" : "light"}>
      <div className="tf-topbar__in">
        <Link href={base} className="tf-logo" aria-label={`${eventName} home`}>
          <span className="tf-logo__mark">{logo}</span>
          <span>{eventName}</span>
        </Link>
        <TopNav base={base} />
        <div className="tf-topbar__actions">
          {me ? (
            <>
              <Link href={`${base}/my`} className="tf-iconbtn tf-iconbtn--labelled" aria-label="My ticket">
                <Ticket aria-hidden />
                <span className="tf-iconbtn__label">My ticket</span>
              </Link>
              <AccountMenu base={base} me={me} />
            </>
          ) : path.startsWith(`${base}/login`) ? null : (
            <Link href={`${base}/login`} className="tf-btn tf-btn--primary">
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

function AccountMenu({ base, me }: { base: string; me: { name: string; role: string } }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const path = usePathname();

  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const item = "flex min-h-11 items-center gap-3 rounded-[10px] px-3 text-[15px] font-semibold text-tf-text hover:bg-tf-sunken [&_svg]:size-[18px] [&_svg]:text-tf-text-2";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={`Account: ${me.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex size-11 items-center justify-center rounded-full"
      >
        <span className="tf-avatar tf-avatar--me">{initials(me.name)}</span>
      </button>
      {open && (
        <div
          role="menu"
          data-theme="light"
          className="absolute right-0 top-[52px] z-40 w-64 rounded-[16px] border border-tf-line bg-tf-surface p-2 text-tf-text"
          style={{ boxShadow: "var(--shadow-toast)" }}
        >
          <div className="px-3 pt-2 pb-3">
            <p className="font-bold">{me.name}</p>
            <p className="text-[13px] text-tf-text-3">{me.role === "organizer" ? "Organizer" : "Attendee"}</p>
          </div>
          <div className="border-t border-tf-line pt-2">
            {me.role === "organizer" && (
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
          </div>
        </div>
      )}
    </div>
  );
}
