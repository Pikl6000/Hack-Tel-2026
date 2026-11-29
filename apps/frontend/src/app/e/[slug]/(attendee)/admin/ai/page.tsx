import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { EventAiChat } from "@/components/admin/event-ai-chat";
import { loadEvent } from "@/lib/event-context";

/** "Edit with AI" for the event's organizers (#97). Creating events stays with the platform admin. */
export default async function OrganizerEventAiPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, me } = await loadEvent(slug);
  if (me?.role !== "organizer" || me.eventId !== event.id) redirect(`/e/${slug}/login?next=/e/${slug}/admin/ai`);

  return (
    <div className="tf-container flex flex-col gap-3 py-4 min-[900px]:py-5">
      <div className="flex min-w-0 flex-col gap-1">
        <Link href={`/e/${slug}/admin`} className="tf-link self-start text-sm">
          <ArrowLeft className="mr-1 size-4" aria-hidden /> Event control
        </Link>
        <h1 className="truncate text-[26px] leading-[32px] font-extrabold tracking-[-0.02em]">Edit {event.name} with AI</h1>
      </div>
      <EventAiChat mode="edit" slug={slug} userKey={me.id} formHref={`/e/${slug}/admin/program`} doneHref={`/e/${slug}/admin/program`} withBottomNav />
    </div>
  );
}
