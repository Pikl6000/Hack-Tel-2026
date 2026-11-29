import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import type { EventResponse } from "@hacktel/shared";
import { EventAiChat } from "@/components/admin/event-ai-chat";
import { BackendError, api } from "@/lib/api";
import { requireAdminPage } from "@/lib/admin-context";

/** "Edit with AI" for a saved event, platform admin (#97). */
export default async function AdminEventAiPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const admin = await requireAdminPage(`/admin/events/${slug}/ai`);
  let details: EventResponse;
  try {
    details = await api<EventResponse>(`/api/events/${encodeURIComponent(slug)}`);
  } catch (e) {
    if (e instanceof BackendError && e.status === 404) notFound();
    throw e;
  }
  const back = `/admin/events/${slug}`;
  return (
    <div className="tf-container flex flex-col gap-3 py-4 min-[900px]:py-5">
      <div className="flex min-w-0 flex-col gap-1">
        <Link href={back} className="tf-link self-start text-sm">
          <ArrowLeft className="mr-1 size-4" aria-hidden /> {details.event.name} settings
        </Link>
        <h1 className="truncate text-[26px] leading-[32px] font-extrabold tracking-[-0.02em]">Edit {details.event.name} with AI</h1>
      </div>
      <EventAiChat mode="edit" slug={slug} userKey={admin.email} formHref={`/admin/events/${slug}/program`} doneHref={back} />
    </div>
  );
}
