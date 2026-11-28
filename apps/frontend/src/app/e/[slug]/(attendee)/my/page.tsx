import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { CalendarSync, Download, MapPin } from "lucide-react";
import { TimeRange, TzToggle } from "@/components/tz";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadEvent } from "@/lib/event-context";

export default async function MyAgendaPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, sessions, rooms, me, registrations } = await loadEvent(slug);
  if (!me) redirect(`/e/${slug}/login?next=/e/${slug}/my`);

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "http";
  const feedPath = me.calendarPath;
  const webcal = `webcal://${host}${feedPath}`;
  const httpsFeed = `${proto}://${host}${feedPath}`;

  const qr = await QRCode.toString(`TF:${event.slug}:${me.id}`, { type: "svg", margin: 1, width: 220 });
  const statusById = new Map(registrations.map((r) => [r.sessionId, r.status]));
  const roomName = new Map(rooms.map((r) => [r.id, r.name]));
  const mine = sessions.filter((s) => statusById.has(s.id) || (s.plenary && s.type !== "break"));

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">My day</h1>
            <p className="text-muted-foreground">Hi {me.name.split(" ")[0]} — here’s your personal agenda.</p>
          </div>
          <TzToggle at={event.start} />
        </div>

        {registrations.length === 0 && (
          <Card>
            <CardContent className="py-6 text-center">
              <p className="mb-3 text-muted-foreground">You haven’t picked any breakout sessions yet.</p>
              <Link href={`/e/${slug}/agenda`} className={buttonVariants()}>Browse the agenda</Link>
            </CardContent>
          </Card>
        )}

        <ol className="relative space-y-3 border-l pl-5">
          {mine.map((s) => {
            const status = statusById.get(s.id);
            return (
              <li key={s.id} className="relative">
                <span className="absolute -left-[1.6rem] top-4 size-3 rounded-full border-2 border-background bg-primary" aria-hidden />
                <Link href={`/e/${slug}/sessions/${s.id}`} className="block rounded-xl border p-4 hover:bg-muted/50">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <TimeRange start={s.start} end={s.end} className="text-sm font-medium text-muted-foreground" />
                    {status === "waitlist" && <Badge variant="outline">Waitlist</Badge>}
                    {status === "checked_in" && <Badge variant="secondary">Checked in</Badge>}
                    {s.plenary && <Badge variant="secondary">Everyone</Badge>}
                  </div>
                  <p className="mt-1 font-semibold">{s.title}</p>
                  <p className="flex items-center gap-1 text-sm text-muted-foreground"><MapPin className="size-3.5" /> {roomName.get(s.roomId)}</p>
                </Link>
              </li>
            );
          })}
        </ol>
      </div>

      <aside className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Your ticket</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-center">
            <div className="mx-auto w-fit rounded-xl bg-white p-2" dangerouslySetInnerHTML={{ __html: qr }} />
            <p className="font-medium">{me.name}</p>
            <p className="text-sm text-muted-foreground">{me.company ?? me.country}{me.isExternal && " · Guest"}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Keep it in your calendar</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <a href={webcal} className={buttonVariants({ className: "w-full" })}>
              <CalendarSync /> Subscribe (auto-updates)
            </a>
            <a href={feedPath} className={buttonVariants({ variant: "outline", className: "w-full" })}>
              <Download /> Download .ics
            </a>
            <p className="break-all text-xs text-muted-foreground">
              Google Calendar: “Other calendars → From URL” and paste <code>{httpsFeed}</code>
            </p>
          </CardContent>
        </Card>
      </aside>
    </div>
  );
}
