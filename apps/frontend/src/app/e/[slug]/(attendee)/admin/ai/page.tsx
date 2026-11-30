import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { EventAiChat } from "@/components/admin/event-ai-chat";
import { OrganizerOnly } from "@/components/admin/organizer-only";
import { loadEventAccess } from "@/lib/event-context";

/** "Edit with AI" for the event's organizers and platform admins (#97). Creating events stays with the platform admin. */
export default async function OrganizerEventAiPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, me, admin, isOrganizer } = await loadEventAccess(slug);
  if (!isOrganizer) {
    if (!me) redirect(`/e/${slug}/login?next=${encodeURIComponent(`/e/${slug}/admin/ai`)}`);
    return <OrganizerOnly slug={slug} eventName={event.name} name={me.name} email={me.email} role={me.role} next={`/e/${slug}/admin/ai`} />;
  }
  const userKey = me?.id ?? `admin:${admin!.id}`;

  return (
    <div className="tf-container flex flex-col gap-3 py-4 min-[900px]:py-5">
      <div className="flex min-w-0 flex-col gap-1">
        <Link href={`/e/${slug}/admin`} className="tf-link self-start text-sm">
          <ArrowLeft className="mr-1 size-4" aria-hidden /> Event control
        </Link>
        <h1 className="truncate text-[26px] leading-[32px] font-extrabold tracking-[-0.02em]">Edit {event.name} with AI</h1>
      </div>
      <EventAiChat mode="edit" slug={slug} userKey={userKey} formHref={`/e/${slug}/admin/program`} doneHref={`/e/${slug}/admin/program`} withBottomNav />
    </div>
  );
}
