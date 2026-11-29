import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ArrowUpRight, Sparkles } from "lucide-react";
import { ProgramEditor } from "@/components/admin/program-editor";
import { loadEvent } from "@/lib/event-context";

/** The event's organizers edit rooms, tracks, speakers and sessions here. */
export default async function OrganizerProgramPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, rooms, tracks, speakers, sessions, me } = await loadEvent(slug);
  if (me?.role !== "organizer" || me.eventId !== event.id) redirect(`/e/${slug}/login?next=/e/${slug}/admin/program`);

  return (
    <div className="tf-container flex flex-col gap-5 py-6 min-[900px]:py-8">
      <Link href={`/e/${slug}/admin`} className="tf-link self-start">
        <ArrowLeft className="mr-1 size-4" aria-hidden /> Event control
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-extrabold tracking-[0.08em] text-tf-accent-text uppercase">Organizer</span>
          <h1 className="text-[32px] leading-[38px] font-extrabold tracking-[-0.02em] min-[900px]:text-[36px] min-[900px]:leading-[42px]">
            Program
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/e/${slug}/admin/ai`} className="tf-btn tf-btn--secondary">
            <Sparkles aria-hidden /> Edit with AI
          </Link>
          <Link href={`/e/${slug}/agenda`} className="tf-btn tf-btn--ghost">
            <ArrowUpRight aria-hidden /> View agenda
          </Link>
        </div>
      </div>
      <ProgramEditor slug={slug} program={{ event, rooms, tracks, speakers, sessions }} />
    </div>
  );
}
