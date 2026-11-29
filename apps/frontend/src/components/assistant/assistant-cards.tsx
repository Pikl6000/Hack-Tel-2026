"use client";

import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Clock, FileText, Info, MapPin, Megaphone, Presentation, Users } from "lucide-react";
import type { ChatCardView } from "@hacktel/shared";
import { useT } from "@/components/i18n";
import { LivePill, TypeBadge } from "@/components/tf/badges";
import { initials } from "@/components/tf/track";
import { Time, TimeRange } from "@/components/tz";
import { floorName } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * Answer cards of the attendee assistant (docs/AI_CHAT.md "Card types").
 * The backend fills the data from the event, so cards only show real items.
 * Each card is one tap target; unknown card types are ignored.
 */
export function AssistantCards({ cards, onNavigate }: { cards: ChatCardView[]; onNavigate?: () => void }) {
  const { t } = useT();
  if (!cards.length) return null;
  return (
    <ul className="ml-9 grid gap-2" aria-label={t("chat.related")}>
      {cards.map((card) => {
        const node = renderCard(card, onNavigate);
        return node ? <li key={`${card.type}:${"id" in card ? card.id : card.title}`}>{node}</li> : null;
      })}
    </ul>
  );
}

function renderCard(card: ChatCardView, onNavigate?: () => void): ReactNode {
  switch (card.type) {
    case "session":
      return <SessionCard data={card.data} onNavigate={onNavigate} />;
    case "room":
      return <RoomCard data={card.data} onNavigate={onNavigate} />;
    case "speaker":
      return <SpeakerCard data={card.data} onNavigate={onNavigate} />;
    case "announcement":
      return <AnnouncementCard data={card.data} />;
    case "material":
      return <MaterialCard data={card.data} onNavigate={onNavigate} />;
    case "info":
      return <InfoCard data={card.data} onNavigate={onNavigate} />;
    default:
      return null;
  }
}

const shell = "block rounded-xl border border-tf-line bg-tf-surface p-3 text-sm text-tf-text transition-colors";
const linked = "hover:border-tf-line-strong hover:bg-tf-surface-2 focus-visible:outline-2 focus-visible:outline-tf-accent";

function CardLink({ href, onNavigate, className, style, children }: { href?: string; onNavigate?: () => void; className?: string; style?: CSSProperties; children: ReactNode }) {
  if (!href) return <div className={cn(shell, className)} style={style}>{children}</div>;
  return (
    <Link href={href} onClick={onNavigate} className={cn(shell, linked, className)} style={style}>
      {children}
    </Link>
  );
}

type Data<T extends ChatCardView["type"]> = Extract<ChatCardView, { type: T }>["data"];

function SessionCard({ data, onNavigate }: { data: Data<"session">; onNavigate?: () => void }) {
  const tr = useT();
  const { t } = tr;
  return (
    <CardLink
      href={data.href}
      onNavigate={onNavigate}
      className="relative overflow-hidden pl-4"
      style={data.track ? ({ "--card-track": data.track.color } as CSSProperties) : undefined}
    >
      <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-[var(--card-track,var(--color-tf-line-strong))]" />
      <span className="mb-1.5 flex flex-wrap items-center gap-1.5">
        {data.status === "live" && <LivePill />}
        <TypeBadge type={data.type} />
        {data.track && <span className="tf-badge">{data.track.name}</span>}
        {data.status === "ended" && <span className="tf-badge tf-badge--outline">{t("chat.card.ended")}</span>}
      </span>
      <span className="block font-bold leading-snug">{data.title}</span>
      <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-tf-text-2">
        <span className="inline-flex items-center gap-1">
          <Clock className="size-3.5" aria-hidden />
          <TimeRange start={data.start} end={data.end} />
        </span>
        {data.room && (
          <span className="inline-flex items-center gap-1">
            <MapPin className="size-3.5" aria-hidden />
            {data.room.name}
            {data.room.floor && ` · ${floorName(tr, data.room.floor)}`}
          </span>
        )}
      </span>
      {data.speakers.length > 0 && <span className="mt-1 block text-tf-text-3">{data.speakers.map((s) => s.name).join(", ")}</span>}
    </CardLink>
  );
}

function RoomCard({ data, onNavigate }: { data: Data<"room">; onNavigate?: () => void }) {
  const tr = useT();
  const { t, tn } = tr;
  return (
    <CardLink href={data.href} onNavigate={onNavigate}>
      <span className="flex items-center gap-2">
        <MapPin className="size-4 shrink-0 text-tf-text-3" aria-hidden />
        <span className="font-bold">{data.name}</span>
        {data.status === "live" && <LivePill className="ml-auto" />}
      </span>
      <span className="mt-1 block text-tf-text-2">
        {[data.floor && floorName(tr, data.floor), tn("info.seats", data.capacity)].filter(Boolean).join(" · ")}
      </span>
      {data.directions && <span className="mt-1 block text-tf-text-3">{data.directions}</span>}
      {data.now && (
        <span className="mt-1.5 block">
          {t("chat.card.now")}: <strong>{data.now.title}</strong> ({t("chat.card.until")} <Time iso={data.now.end} />)
        </span>
      )}
      {data.next && (
        <span className="mt-1 block text-tf-text-2">
          {t("chat.card.next")}: {data.next.title} · <Time iso={data.next.start} />
        </span>
      )}
      {!data.now && !data.next && <span className="mt-1 block text-tf-text-3">{t("chat.card.idle")}</span>}
    </CardLink>
  );
}

function SpeakerCard({ data, onNavigate }: { data: Data<"speaker">; onNavigate?: () => void }) {
  const { tn } = useT();
  return (
    <CardLink href={data.href} onNavigate={onNavigate} className="flex items-center gap-3">
      {data.photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- speaker photos can be any https URL
        <img src={data.photoUrl} alt="" className="size-10 shrink-0 rounded-full object-cover" />
      ) : (
        <span className="tf-avatar size-10 shrink-0" aria-hidden>
          {initials(data.name)}
        </span>
      )}
      <span className="min-w-0">
        <span className="block font-bold">{data.name}</span>
        <span className="block text-tf-text-2">{[data.title, data.company].filter(Boolean).join(" · ")}</span>
        {data.sessions.length > 0 && (
          <span className="mt-0.5 inline-flex items-center gap-1 text-tf-text-3">
            <Users className="size-3.5" aria-hidden />
            {tn("chat.card.sessions", data.sessions.length)}
          </span>
        )}
      </span>
    </CardLink>
  );
}

function AnnouncementCard({ data }: { data: Data<"announcement"> }) {
  const warning = data.level === "warning";
  return (
    <div className={cn(shell, "flex gap-2", warning && "border-tf-warning-line bg-tf-warning-bg text-tf-warning-text")}>
      <Megaphone className={cn("mt-0.5 size-4 shrink-0", warning ? "text-tf-warning-icon" : "text-tf-text-3")} aria-hidden />
      <span className="min-w-0">
        <span className="block whitespace-pre-wrap">{data.message}</span>
        <span className="mt-1 block text-xs opacity-80">
          <Time iso={data.createdAt} />
        </span>
      </span>
    </div>
  );
}

function MaterialCard({ data, onNavigate }: { data: Data<"material">; onNavigate?: () => void }) {
  const Icon = data.kind === "slides" ? Presentation : FileText;
  return (
    <CardLink href={data.href} onNavigate={onNavigate} className="flex gap-2">
      <Icon className="mt-0.5 size-4 shrink-0 text-tf-text-3" aria-hidden />
      <span className="min-w-0">
        <span className="block font-bold">{data.title}</span>
        {data.session && <span className="block text-tf-text-2">{data.session.title}</span>}
        {data.description && <span className="mt-0.5 line-clamp-2 block text-tf-text-3">{data.description}</span>}
      </span>
    </CardLink>
  );
}

function InfoCard({ data, onNavigate }: { data: Data<"info">; onNavigate?: () => void }) {
  return (
    <CardLink href={data.href} onNavigate={onNavigate} className="flex gap-2">
      <Info className="mt-0.5 size-4 shrink-0 text-tf-text-3" aria-hidden />
      <span className="min-w-0">
        <span className="block font-bold">{data.title}</span>
        <span className="mt-0.5 line-clamp-3 block whitespace-pre-line text-tf-text-2">{data.body}</span>
      </span>
    </CardLink>
  );
}
