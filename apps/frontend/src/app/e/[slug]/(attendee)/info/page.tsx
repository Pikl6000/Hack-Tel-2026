import { ArrowUpRight, CircleHelp, Navigation, Wifi } from "lucide-react";
import { CopyWifiButton } from "@/components/info/copy-wifi-button";
import { VenueMapCard } from "@/components/info/venue-map";
import { VenueNavActions } from "@/components/info/venue-nav-actions";
import { HeroArt } from "@/components/tf/hero-art";
import { loadEvent } from "@/lib/event-context";
import { formatDate } from "@hacktel/shared";
import { getT } from "@/lib/i18n/server";
import { hasCoordinates } from "@/lib/venue-maps";
import { floorName, floorOrder } from "@/lib/i18n";

export default async function InfoPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, rooms } = await loadEvent(slug);
  const tr = await getT();
  const { t, tn, locale } = tr;
  // Sections only show real data: a new event must never display placeholder text.
  const roomFloor = (floor?: string) => floorName(tr, floor);
  const floorRank = new Map<string, number>();
  for (const room of rooms) {
    const label = roomFloor(room.floor);
    const rank = floorOrder(room.floor);
    const prev = floorRank.get(label);
    if (prev === undefined || rank < prev) floorRank.set(label, rank);
  }
  const floors = [...floorRank.keys()].sort(
    (a, b) => (floorRank.get(a) ?? 10_000) - (floorRank.get(b) ?? 10_000) || a.localeCompare(b, locale),
  );
  const showRooms = rooms.length > 0 || Boolean(event.venue.floorPlanUrl);
  const entries = event.info.filter((entry) => entry.title.trim() && entry.body.trim());
  const travel = entries.filter((entry) => /getting (here|there)|transport|travel/i.test(entry.title));
  const help = entries.filter((entry) => !travel.includes(entry) && /help|contact/i.test(entry.title));
  const details = entries.filter((entry) => !travel.includes(entry) && !help.includes(entry));
  const wifi = event.wifi?.ssid.trim() ? event.wifi : undefined;
  const showTravel = travel.length > 0 || hasCoordinates(event.venue);
  const showMain = showRooms || details.length > 0;
  const showSide = Boolean(wifi) || showTravel || help.length > 0;
  const empty = !showMain && !showSide;
  const headingClass = "text-[22px] leading-7 font-extrabold tracking-[-0.02em] min-[900px]:text-[28px] min-[900px]:leading-9";

  return (
    <>
      <section className="tf-hero overflow-visible py-6 min-[900px]:py-12">
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
          <HeroArt size={520} style={{ opacity: 0.4 }} />
        </div>
        <div className="tf-container relative">
          <div className="flex max-w-[720px] flex-col gap-3">
            <p className="tf-hero__eyebrow">{t("info.eyebrow")}</p>
            <h1 className="text-[32px] leading-[38px] font-extrabold tracking-[-0.03em] min-[900px]:text-[56px] min-[900px]:leading-[60px]">{event.venue.name}</h1>
            {event.venue.address && <p className="text-[15px] leading-6 text-tf-text-2 min-[900px]:text-lg">{event.venue.address}</p>}
            <p className="text-sm text-tf-text-3">{formatDate(event.start, event.timezone, locale)}</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <VenueNavActions venue={event.venue} variant="hero" />
              {showRooms && <a href="#rooms" className="tf-btn tf-btn--ghost min-h-12 flex-1 min-[900px]:min-h-[52px] min-[900px]:flex-none">{t("info.roomPlan")}</a>}
            </div>
          </div>
        </div>
      </section>

      <div className="tf-container py-6 min-[900px]:py-10">
        {empty ? (
          <p className="tf-card max-w-[720px] text-[15px] leading-relaxed text-tf-text-2">{t("info.empty")}</p>
        ) : (
          <div className="tf-split flex-col gap-6 min-[900px]:flex-row min-[900px]:gap-8">
            {showMain && <div className="tf-split__main contents min-[900px]:block min-[900px]:flex-[999_1_560px] min-[900px]:space-y-10">
              {showRooms && <section id="rooms" className="order-0 w-full scroll-mt-24 space-y-3" aria-labelledby="rooms-title">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 id="rooms-title" className={headingClass}>{t("info.roomsByFloor")}</h2>
                  {event.venue.floorPlanUrl && <a href={event.venue.floorPlanUrl} target="_blank" rel="noreferrer" className="tf-link gap-1 text-sm">{t("info.floorPlan")}<ArrowUpRight className="size-4" aria-hidden /></a>}
                </div>
                {floors.length > 0 && (
                  <div className="space-y-3">
                    {floors.map((floor) => (
                      <div key={floor || "no-floor"} className="tf-card flex flex-col gap-3 min-[900px]:flex-row min-[900px]:gap-4">
                        {floor && <h3 className="tf-overline min-[900px]:w-24 min-[900px]:shrink-0 min-[900px]:pt-4">{floor}</h3>}
                        <ul className="grid flex-1 gap-2 min-[900px]:grid-cols-2">
                          {rooms.filter((room) => roomFloor(room.floor) === floor).map((room) => (
                            <li key={room.id} className="rounded-[var(--radius-md)] bg-tf-surface-2 p-3">
                              <p className="font-bold">{room.name}</p>
                              <p className="tf-num mt-1 text-sm text-tf-text-2">{tn("info.seats", room.capacity)}</p>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
              </section>}

              {details.map((entry, index) => (
                <section key={`${entry.title}-${index}`} className="order-3 w-full space-y-3" aria-labelledby={`info-${index}`}>
                  <h2 id={`info-${index}`} className={headingClass}>{entry.title}</h2>
                  <div className="tf-card"><p className="max-w-[720px] text-[15px] leading-relaxed whitespace-pre-line text-tf-text-2">{entry.body}</p></div>
                </section>
              ))}
            </div>}

            {showSide && <aside className={`tf-split__side contents min-[900px]:block min-[900px]:flex-[1_1_340px] min-[900px]:space-y-8${showMain ? "" : " min-[900px]:max-w-[720px]"}`} aria-label={t("info.essentials")}>
              {wifi && <section className="order-1 w-full space-y-3" aria-labelledby="wifi-title">
                <h2 id="wifi-title" className={headingClass}>{t("info.wifi")}</h2>
                <div className="tf-card p-0">
                  <div className="space-y-4 rounded-[inherit] p-4 text-tf-text min-[900px]:p-5">
                    <div className="flex items-start gap-3">
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-tf-accent-subtle text-tf-accent-text"><Wifi className="size-[22px]" aria-hidden /></span>
                      <dl className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
                        <dt className="text-tf-text-3">{t("info.network")}</dt><dd className="font-bold break-words">{wifi.ssid}</dd>
                        {wifi.password && <><dt className="text-tf-text-3">{t("info.password")}</dt><dd className="tf-num font-bold break-words select-all">{wifi.password}</dd></>}
                      </dl>
                    </div>
                    {wifi.password && <CopyWifiButton password={wifi.password} />}
                  </div>
                </div>
              </section>}

              {showTravel && <section id="map" className="order-2 w-full scroll-mt-24 space-y-3" aria-labelledby="travel-title">
                <h2 id="travel-title" className={headingClass}>{t("info.gettingHere")}</h2>
                <VenueMapCard venue={event.venue} brandColor={event.brandColor} />
                {travel.length > 0 && <div className="tf-card flex items-start gap-3">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-tf-info-bg text-tf-info-text"><Navigation className="size-[22px]" aria-hidden /></span>
                  <div className="space-y-3 text-[15px] leading-relaxed text-tf-text-2">
                    {travel.map((entry, index) => <div key={`${entry.title}-${index}`}>{entry.title !== "Getting here" && <h3 className="mb-1 font-bold text-tf-text">{entry.title}</h3>}<p className="whitespace-pre-line">{entry.body}</p></div>)}
                  </div>
                </div>}
              </section>}

              {help.length > 0 && <section className="order-4 w-full space-y-3" aria-labelledby="help-title">
                <h2 id="help-title" className={headingClass}>{t("info.help")}</h2>
                <div className="tf-card flex items-start gap-3">
                  <CircleHelp className="mt-0.5 size-[22px] shrink-0 text-tf-text-3" aria-hidden />
                  <div className="space-y-2 text-sm leading-relaxed text-tf-text-2">
                    {help.map((entry, index) => <div key={`${entry.title}-${index}`}><h3 className="font-bold text-tf-text">{entry.title}</h3><p className="whitespace-pre-line">{entry.body}</p></div>)}
                  </div>
                </div>
              </section>}
            </aside>}
          </div>
        )}
      </div>
    </>
  );
}
