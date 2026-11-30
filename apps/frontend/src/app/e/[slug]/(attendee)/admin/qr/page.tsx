import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { ArrowLeft, MapPin, ScanLine } from "lucide-react";
import { OrganizerOnly } from "@/components/admin/organizer-only";
import { PrintButton } from "@/components/print-button";
import { TrackBadge } from "@/components/tf/badges";
import { initials } from "@/components/tf/track";
import { loadEventAccess } from "@/lib/event-context";
import { formatDate, formatRange } from "@hacktel/shared";

export default async function AdminDoorQrPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, sessions, rooms, tracks, me, isOrganizer } = await loadEventAccess(slug);
  if (!isOrganizer) {
    if (!me) redirect(`/e/${slug}/login?next=${encodeURIComponent(`/e/${slug}/admin/qr`)}`);
    return <OrganizerOnly slug={slug} eventName={event.name} name={me.name} email={me.email} role={me.role} next={`/e/${slug}/admin/qr`} />;
  }

  const h = await headers();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000").split(",")[0].trim() || "localhost:3000";
  const proto = (h.get("x-forwarded-proto") ?? "http").split(",")[0].trim() || "http";
  const origin = `${proto}://${host}`;

  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const trackById = new Map(tracks.map((t) => [t.id, t]));
  const checkInSessions = sessions.filter((s) => s.type !== "break");

  const cards = await Promise.all(
    checkInSessions.map(async (s) => {
      const checkInPath = `/e/${encodeURIComponent(slug)}/sessions/${encodeURIComponent(s.id)}?checkin=1`;
      const svg = await QRCode.toString(`${origin}${checkInPath}`, {
        type: "svg",
        margin: 1,
        width: 200,
        color: { dark: "#0a0a0f", light: "#ffffff" },
      });
      return {
        session: s,
        room: roomById.get(s.roomId),
        track: s.trackId ? trackById.get(s.trackId) : undefined,
        checkInPath,
        svg,
      };
    }),
  );

  return (
    <div className="tf-container flex flex-col gap-6 py-6 min-[900px]:py-8 print:py-0">
      <header className="flex flex-wrap items-end justify-between gap-4 print:hidden">
        <div className="flex flex-col gap-1">
          <Link href={`/e/${slug}/admin`} className="tf-link w-fit gap-1.5 text-sm">
            <ArrowLeft className="size-4" aria-hidden />
            Back to Event control
          </Link>
          <span className="mt-1 text-xs font-extrabold tracking-[0.08em] text-tf-accent-text uppercase">
            Organizer · Room signage
          </span>
          <h1 className="text-[30px] leading-[36px] font-extrabold tracking-[-0.02em] min-[900px]:text-[36px] min-[900px]:leading-[42px]">
            Printable room-door QR codes
          </h1>
          <p className="text-sm text-tf-text-2">
            Place each poster on the matching room door. Attendees scan to open the session and check in automatically.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link href={`/e/${slug}/admin/scan`} className="tf-btn tf-btn--secondary">
            <ScanLine aria-hidden />
            Ticket scanner
          </Link>
          <PrintButton />
        </div>
      </header>

      <div className="grid gap-5 sm:grid-cols-2 min-[1100px]:grid-cols-3 print:grid-cols-2 print:gap-4">
        {cards.map(({ session: s, room, track, checkInPath, svg }) => (
          <article
            key={s.id}
            className="tf-card flex break-inside-avoid flex-col justify-between gap-4 border-tf-line-strong p-5 print:border print:border-black/25 print:shadow-none"
          >
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold tracking-[0.06em] text-tf-accent-text uppercase">
                  <MapPin className="size-3.5 shrink-0" aria-hidden />
                  {room ? [room.name, room.floor].filter(Boolean).join(" · ") : "Room TBD"}
                </span>
                <span className="text-xs font-semibold text-tf-text-3 tabular-nums">
                  {formatRange(s.start, s.end, event.timezone)}
                </span>
              </div>

              <h2 className="text-lg leading-snug font-extrabold text-tf-text">{s.title}</h2>

              <div className="flex flex-wrap items-center gap-1.5">
                {track && <TrackBadge trackId={track.id} name={track.name} />}
                {s.plenary && <span className="tf-badge">Everyone</span>}
              </div>
            </div>

            <div className="flex flex-col items-center gap-2.5 rounded-[14px] border border-tf-line bg-white p-4 text-center">
              <div
                className="leading-0"
                role="img"
                aria-label={`Door check-in QR code for ${s.title}`}
                dangerouslySetInnerHTML={{ __html: svg }}
              />
              <p className="text-sm font-extrabold text-[#0a0a0f]">Scan to check in</p>
              <p className="text-[11px] font-medium break-all text-[#52525b]">{checkInPath}</p>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-tf-line pt-2.5 text-xs text-tf-text-3">
              <span className="inline-flex items-center gap-1.5 font-bold text-tf-text-2">
                <span className="inline-flex size-5 items-center justify-center rounded-[5px] bg-tf-accent text-[10px] font-extrabold text-[var(--on-accent)]">
                  {initials(event.name) || "TF"}
                </span>
                {event.name}
              </span>
              <span>{formatDate(s.start, event.timezone)}</span>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
