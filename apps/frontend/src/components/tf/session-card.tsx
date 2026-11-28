"use client";

import Image from "next/image";
import Link from "next/link";
import { AlertTriangle, Clock, MapPin } from "lucide-react";
import { CapacityBar } from "@/components/capacity-bar";
import { useT } from "@/components/i18n";
import { floorName } from "@/lib/i18n";
import { RegisterButton } from "@/components/register-button";
import { TimeRange } from "@/components/tz";
import { cn } from "@/lib/utils";
import type { RegistrationStatus, Room, SessionWithStats, Speaker, Track } from "@hacktel/shared";
import { LivePill, TrackBadge, TypeBadge } from "./badges";
import { initials, trackKey } from "./track";

/**
 * TF session card (`tf-session`): 4 px track stripe, badges, title, time · room,
 * speakers, capacity, conflict notice and the agenda button.
 * Pass `register={false}` for read-only lists (Now, Home).
 */
export function SessionCard({
  slug,
  session: s,
  room,
  track,
  speakers = [],
  status,
  loggedIn,
  live,
  conflict,
  register = true,
  showCapacity = true,
  className,
}: {
  slug: string;
  session: SessionWithStats;
  room?: Room;
  track?: Track;
  speakers?: Speaker[];
  status?: RegistrationStatus;
  loggedIn: boolean;
  live?: boolean;
  /** Title of a session in the attendee's agenda that overlaps this one. */
  conflict?: string;
  register?: boolean;
  showCapacity?: boolean;
  className?: string;
}) {
  const tr = useT();
  const { t } = tr;
  const mine = !!status && status !== "waitlist";
  return (
    <article
      className={cn("tf-session", live && "tf-session--live", mine && live && "tf-session--mine", className)}
      data-track={trackKey(s.trackId)}
    >
      <div className="tf-session__badges">
        {live && <LivePill />}
        <TypeBadge type={s.type} />
        {track && <TrackBadge trackId={track.id} name={track.name} />}
        {s.plenary && <span className="tf-badge">{t("card.everyone")}</span>}
        {mine && !register && <span className="tf-badge tf-badge--mine">{t("common.inMyAgenda")}</span>}
        {status === "waitlist" && !register && <span className="tf-badge tf-badge--wait">{t("card.onWaitlist")}</span>}
      </div>
      <Link href={`/e/${slug}/sessions/${s.id}`} className="tf-session__title hover:underline">
        {s.title}
      </Link>
      <div className="tf-session__meta">
        <span>
          <Clock aria-hidden />
          <TimeRange start={s.start} end={s.end} />
        </span>
        {room && (
          <span>
            <MapPin aria-hidden />
            {room.name}
            {room.floor && ` · ${floorName(tr, room.floor)}`}
          </span>
        )}
      </div>
      {speakers.length > 0 && (
        <div className="tf-session__people">
          <span className="flex" aria-hidden>
            {speakers.slice(0, 3).map((p) => (
              <span key={p.id} className="tf-avatar">
                {p.photoUrl ? (
                  <Image src={p.photoUrl} alt="" width={28} height={28} unoptimized className="size-full object-cover" />
                ) : (
                  initials(p.name)
                )}
              </span>
            ))}
          </span>
          <span>{speakers.map((p) => p.name).join(", ")}</span>
        </div>
      )}
      {showCapacity && !s.plenary && <CapacityBar stats={s.stats} />}
      {conflict && (
        <div className="tf-conflict" role="status">
          <AlertTriangle aria-hidden />
          {/* One line is enough on the card; the add toast and My day explain how to resolve it. */}
          <strong>{t("card.overlaps", { title: conflict })}</strong>
        </div>
      )}
      {register && !s.plenary && (
        <div className="mt-auto">
          <RegisterButton sessionId={s.id} status={status} loggedIn={loggedIn} slug={slug} full={s.stats.going >= s.stats.capacity} />
        </div>
      )}
    </article>
  );
}
