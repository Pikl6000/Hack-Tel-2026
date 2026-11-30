import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, QrCode } from "lucide-react";
import { OrganizerOnly } from "@/components/admin/organizer-only";
import { OrganizerScanner } from "@/components/organizer-scanner";
import { loadEventAccess } from "@/lib/event-context";

export default async function AdminScanPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ sessionId?: string }>;
}) {
  const { slug } = await params;
  const { sessionId } = await searchParams;
  const { event, sessions, rooms, me, isOrganizer, now } = await loadEventAccess(slug);
  if (!isOrganizer) {
    const scanPath = sessionId ? `/e/${slug}/admin/scan?sessionId=${encodeURIComponent(sessionId)}` : `/e/${slug}/admin/scan`;
    if (!me) redirect(`/e/${slug}/login?next=${encodeURIComponent(scanPath)}`);
    return <OrganizerOnly slug={slug} eventName={event.name} name={me.name} email={me.email} role={me.role} next={scanPath} />;
  }

  const checkInSessions = sessions.filter((s) => s.type !== "break");
  const roomNames = Object.fromEntries(rooms.map((r) => [r.id, r.name]));

  return (
    <div className="tf-container flex flex-col gap-6 py-6 min-[900px]:py-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <Link href={`/e/${slug}/admin`} className="tf-link w-fit gap-1.5 text-sm">
            <ArrowLeft className="size-4" aria-hidden />
            Back to Event control
          </Link>
          <span className="mt-1 text-xs font-extrabold tracking-[0.08em] text-tf-accent-text uppercase">
            Organizer · Check-in
          </span>
          <h1 className="text-[30px] leading-[36px] font-extrabold tracking-[-0.02em] min-[900px]:text-[36px] min-[900px]:leading-[42px]">
            Ticket scanner
          </h1>
        </div>
        <Link href={`/e/${slug}/admin/qr`} className="tf-btn tf-btn--secondary">
          <QrCode aria-hidden />
          Door QR codes
        </Link>
      </header>

      <OrganizerScanner
        slug={slug}
        eventName={event.name}
        sessions={checkInSessions}
        roomNames={roomNames}
        initialSessionId={sessionId}
        nowIso={now.toISOString()}
      />
    </div>
  );
}
