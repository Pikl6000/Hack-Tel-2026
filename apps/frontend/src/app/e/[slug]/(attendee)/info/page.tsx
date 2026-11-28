import { MapPin, Wifi } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadEvent } from "@/lib/event-context";
import { formatDate } from "@hacktel/shared";

export default async function InfoPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, rooms } = await loadEvent(slug);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Practical info</h1>
        <p className="text-muted-foreground">{formatDate(event.start, event.timezone)} · {event.venue.name}</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><MapPin className="size-5" /> Venue</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            <p className="font-medium">{event.venue.name}</p>
            <p className="text-muted-foreground">{event.venue.address}</p>
            {event.venue.mapUrl && <a href={event.venue.mapUrl} className="text-sm text-primary hover:underline" target="_blank" rel="noreferrer">Open map ↗</a>}
            <ul className="pt-2 text-sm">
              {rooms.map((r) => (
                <li key={r.id} className="flex justify-between border-b py-1.5 last:border-0">
                  <span>{r.name}</span>
                  <span className="text-muted-foreground">{r.floor}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        {event.wifi && (
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><Wifi className="size-5" /> Wi-Fi</CardTitle></CardHeader>
            <CardContent className="space-y-1">
              <p>Network: <strong>{event.wifi.ssid}</strong></p>
              <p>Password: <strong className="font-mono">{event.wifi.password}</strong></p>
            </CardContent>
          </Card>
        )}
        {event.info.map((i) => (
          <Card key={i.title}>
            <CardHeader><CardTitle>{i.title}</CardTitle></CardHeader>
            <CardContent><p className="text-muted-foreground">{i.body}</p></CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
