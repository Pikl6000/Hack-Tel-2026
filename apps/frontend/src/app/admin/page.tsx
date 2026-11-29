import Link from "next/link";
import { ArrowUpRight, Plus, Settings } from "lucide-react";
import type { AdminEventsResponse, AdminsResponse } from "@hacktel/shared";
import { formatDate } from "@hacktel/shared";
import { AdminsPanel } from "@/components/admin/admins-panel";
import { DuplicateEventButton } from "@/components/admin/duplicate-event-dialog";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { requireAdminPage } from "@/lib/admin-context";

export default async function AdminHome() {
  const me = await requireAdminPage("/admin");
  const [{ events }, { admins }] = await Promise.all([
    api<AdminEventsResponse>("/api/admin/events"),
    api<AdminsResponse>("/api/admin/admins"),
  ]);

  return (
    <div className="tf-container flex flex-col gap-6 py-6 min-[900px]:py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-extrabold tracking-[0.08em] text-tf-accent-text uppercase">Admin</span>
          <h1 className="text-[32px] leading-[38px] font-extrabold tracking-[-0.02em] min-[900px]:text-[36px] min-[900px]:leading-[42px]">
            Events
          </h1>
        </div>
        <Link href="/admin/events/new" className="tf-btn tf-btn--primary">
          <Plus aria-hidden /> New event
        </Link>
      </div>

      <div className="flex flex-wrap items-start gap-6">
        <section aria-label="Events" className="flex min-w-0 flex-[999_1_560px] flex-col gap-3">
          {events.length === 0 && (
            <div className="tf-card p-6 text-center text-tf-text-2">No events yet. Create the first one.</div>
          )}
          {events.map((e) => (
            <article key={e.id} className="tf-card flex flex-col gap-3 p-5">
              <div className="flex items-start gap-3">
                <span
                  className="mt-1 size-3 shrink-0 rounded-full"
                  style={{ background: /^#[0-9a-f]{6}$/i.test(e.brandColor) ? e.brandColor : undefined }}
                  aria-hidden
                />
                <div className="flex min-w-0 flex-col gap-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg leading-6 font-bold">{e.name}</h2>
                    {e.status === "draft" && (
                      <Badge variant="outline" className="border-tf-warning-line bg-tf-warning-bg text-tf-warning-text font-semibold">
                        Draft
                      </Badge>
                    )}
                    {e.status === "archived" && (
                      <Badge variant="secondary" className="font-semibold">
                        Archived
                      </Badge>
                    )}
                  </div>
                  <span className="text-[13px] text-tf-text-2">
                    {formatDate(e.start, e.timezone)} · {e.venue.name} · /e/{e.slug}
                  </span>
                </div>
              </div>
              <p className="text-[13px] text-tf-text-3 tabular-nums">
                {e.counts.sessions} sessions · {e.counts.attendees} people · {e.counts.organizers}{" "}
                {e.counts.organizers === 1 ? "organizer" : "organizers"}
              </p>
              <div className="flex flex-wrap gap-2">
                <Link href={`/admin/events/${e.slug}`} className="tf-btn tf-btn--secondary">
                  <Settings aria-hidden /> Settings &amp; roles
                </Link>
                <Link href={`/e/${e.slug}`} className="tf-btn tf-btn--ghost">
                  <ArrowUpRight aria-hidden /> Open event
                </Link>
                <DuplicateEventButton event={e} />
              </div>
            </article>
          ))}
        </section>

        <section className="tf-card flex min-w-0 flex-[1_1_320px] flex-col gap-4 p-6" aria-labelledby="admins-title">
          <div className="flex flex-col gap-1">
            <h2 id="admins-title" className="text-xl leading-[26px] font-bold">
              Platform admins
            </h2>
            <p className="text-[13px] text-tf-text-2">Admins create events and hand out roles in any event.</p>
          </div>
          <AdminsPanel admins={admins} meId={me.id} />
        </section>
      </div>
    </div>
  );
}
