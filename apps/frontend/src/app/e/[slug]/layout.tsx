import Link from "next/link";
import { CalendarDays, House, Images, Radio, Ticket } from "lucide-react";
import { BottomNavLink, NavLink } from "@/components/nav-link";
import { LogoutButton } from "@/components/logout-button";
import { TzProvider } from "@/components/tz";
import { buttonVariants } from "@/components/ui/button";
import { loadAnnouncements, loadEvent } from "@/lib/event-context";

export default async function EventLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, me } = await loadEvent(slug);
  const [latest] = await loadAnnouncements(slug);
  const base = `/e/${slug}`;

  return (
    <TzProvider eventTz={event.timezone}>
      <div className="min-h-dvh pb-20 md:pb-0">
        <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
            <Link href={base} className="font-bold tracking-tight">
              <span className="text-primary">{event.name.split(" ")[0]}</span> {event.name.split(" ").slice(1).join(" ")}
            </Link>
            <nav className="hidden items-center gap-1 md:flex">
              <NavLink href={base} exact>Home</NavLink>
              <NavLink href={`${base}/agenda`}>Agenda</NavLink>
              <NavLink href={`${base}/now`}>Now</NavLink>
              <NavLink href={`${base}/speakers`}>Speakers</NavLink>
              <NavLink href={`${base}/gallery`}>Gallery</NavLink>
              <NavLink href={`${base}/info`}>Info</NavLink>
              {me?.role === "organizer" && <NavLink href={`${base}/admin`}>Admin</NavLink>}
            </nav>
            <div className="ml-auto flex items-center gap-2">
              {me ? (
                <>
                  <Link href={`${base}/my`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                    <Ticket /> {me.name.split(" ")[0]}
                  </Link>
                  <LogoutButton />
                </>
              ) : (
                <Link href={`${base}/login`} className={buttonVariants({ size: "sm" })}>
                  Sign in
                </Link>
              )}
            </div>
          </div>
          {latest?.level === "warning" && (
            <div className="bg-amber-500/15 px-4 py-2 text-center text-sm text-amber-900 dark:text-amber-200">
              <strong>Update:</strong> {latest.message}
            </div>
          )}
        </header>

        <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>

        <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
          <BottomNavLink href={base} exact icon={<House />} label="Home" />
          <BottomNavLink href={`${base}/agenda`} icon={<CalendarDays />} label="Agenda" />
          <BottomNavLink href={`${base}/now`} icon={<Radio />} label="Now" />
          <BottomNavLink href={`${base}/my`} icon={<Ticket />} label="My day" />
          <BottomNavLink href={`${base}/gallery`} icon={<Images />} label="Photos" />
        </nav>
      </div>
    </TzProvider>
  );
}
