import Link from "next/link";
import { ArrowRight, MapPin } from "lucide-react";
import type { EventsResponse } from "@hacktel/shared";
import { formatDate } from "@hacktel/shared";
import { HeroArt } from "@/components/tf/hero-art";
import { api } from "@/lib/api";

export const dynamic = "force-dynamic";

const HEX = /^#[0-9a-f]{6}$/i;

/** Landing page: every event on this installation, soonest first. */
export default async function Root() {
  const { events } = await api<EventsResponse>("/api/events");
  const sorted = [...events].sort((a, b) => a.start.localeCompare(b.start));

  return (
    <div className="tf-page">
      <section data-theme="dark" className="tf-hero">
        <HeroArt size={560} style={{ right: -220, top: -180 }} />
        <div className="tf-container relative flex flex-col gap-2 pt-14 pb-10 min-[900px]:pt-20 min-[900px]:pb-14">
          <span className="tf-overline">Beyond the Agenda</span>
          <h1 className="text-[34px] leading-[38px] font-extrabold tracking-[-0.02em] min-[900px]:text-[52px] min-[900px]:leading-[56px]">
            Your event companion.
          </h1>
          <p className="max-w-[560px] text-[17px] leading-[26px] text-tf-text-2">
            Agenda, live updates and memories in the browser. No app to download.
          </p>
        </div>
      </section>

      <main className="tf-container flex flex-col gap-4 py-8">
        <h2 className="text-xl leading-[26px] font-bold">Events</h2>
        {sorted.length === 0 ? (
          <p className="text-tf-text-2">No events yet.</p>
        ) : (
          <ul className="grid gap-4 min-[700px]:grid-cols-2">
            {sorted.map((e) => (
              <li key={e.id}>
                <Link
                  href={`/e/${e.slug}`}
                  className="tf-card flex h-full flex-col gap-2 p-5 text-tf-text no-underline transition-colors hover:border-tf-line-strong"
                >
                  <span className="flex items-center gap-2.5">
                    {e.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={e.logoUrl} alt="" className="size-8 rounded-[9px] object-cover" />
                    ) : (
                      <span
                        className="size-8 shrink-0 rounded-[9px]"
                        style={{ background: HEX.test(e.brandColor) ? e.brandColor : "var(--accent)" }}
                        aria-hidden
                      />
                    )}
                    <span className="text-[13px] font-semibold text-tf-text-2">{formatDate(e.start, e.timezone)}</span>
                  </span>
                  <span className="text-xl leading-[26px] font-extrabold">{e.name}</span>
                  {e.tagline && <span className="text-[15px] text-tf-text-2">{e.tagline}</span>}
                  <span className="mt-auto flex items-center justify-between gap-3 pt-2 text-[13px] text-tf-text-3">
                    <span className="flex items-center gap-1.5">
                      <MapPin className="size-4" aria-hidden /> {e.venue.name}
                    </span>
                    <ArrowRight className="size-5 text-tf-accent-text" aria-hidden />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <p className="pt-4 text-[13px] text-tf-text-3">
          Running an event?{" "}
          <Link href="/admin" className="tf-link min-h-0 text-[13px]">
            Platform admin
          </Link>
        </p>
      </main>
    </div>
  );
}
