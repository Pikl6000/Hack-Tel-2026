import Link from "next/link";
import { TimeRange } from "@/components/tz";
import { loadEvent } from "@/lib/event-context";

export default async function SpeakersPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { speakers, sessions } = await loadEvent(slug);

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold tracking-tight">Speakers</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {speakers.map((p) => (
          <article key={p.id} className="space-y-3 rounded-xl border p-5">
            <div className="flex items-center gap-3">
              <div className="flex size-14 items-center justify-center rounded-full bg-primary/10 text-lg font-semibold text-primary">
                {p.name.split(" ").map((n) => n[0]).join("")}
              </div>
              <div>
                <h2 className="font-semibold">{p.name}</h2>
                <p className="text-sm text-muted-foreground">{p.title}, {p.company}</p>
                <p className="text-xs text-muted-foreground">{p.country}</p>
              </div>
            </div>
            <p className="text-sm">{p.bio}</p>
            <ul className="space-y-1 text-sm">
              {sessions
                .filter((s) => s.speakerIds.includes(p.id))
                .map((s) => (
                  <li key={s.id}>
                    <Link href={`/e/${slug}/sessions/${s.id}`} className="hover:underline">
                      <TimeRange start={s.start} end={s.end} className="text-muted-foreground" /> · {s.title}
                    </Link>
                  </li>
                ))}
            </ul>
          </article>
        ))}
      </div>
    </div>
  );
}
