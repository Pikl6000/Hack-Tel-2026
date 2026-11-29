import Link from "next/link";
import { ArrowLeft, PenLine, Sparkles } from "lucide-react";
import { EventAiChat } from "@/components/admin/event-ai-chat";
import { EventForm } from "@/components/admin/event-form";
import { requireAdminPage } from "@/lib/admin-context";
import { cn } from "@/lib/utils";

/** New event: "Create with AI" (default, #97) or the classic form (`?mode=form`). */
export default async function NewEventPage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const { mode } = await searchParams;
  const admin = await requireAdminPage(`/admin/events/new${mode === "form" ? "?mode=form" : ""}`);
  const form = mode === "form";

  const switcher = (
    <nav className="tf-seg self-start" aria-label="How to create the event">
      <Link href="/admin/events/new" aria-current={!form ? "page" : undefined} className={cn(segItem, !form && segActive)}>
        <Sparkles className="size-4" aria-hidden /> Create with AI
      </Link>
      <Link href="/admin/events/new?mode=form" aria-current={form ? "page" : undefined} className={cn(segItem, form && segActive)}>
        <PenLine className="size-4" aria-hidden /> Use the form
      </Link>
    </nav>
  );

  if (!form) {
    return (
      <div className="tf-container flex flex-col gap-3 py-4 min-[900px]:py-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <Link href="/admin" className="tf-link self-start text-sm">
              <ArrowLeft className="mr-1 size-4" aria-hidden /> All events
            </Link>
            <h1 className="text-[26px] leading-[32px] font-extrabold tracking-[-0.02em]">New event</h1>
          </div>
          {switcher}
        </div>
        <EventAiChat mode="create" userKey={admin.email} formHref="/admin/events/new?mode=form" />
      </div>
    );
  }

  return (
    <div className="tf-container flex max-w-[720px] flex-col gap-5 py-6 min-[900px]:py-8">
      <Link href="/admin" className="tf-link self-start">
        <ArrowLeft className="mr-1 size-4" aria-hidden /> All events
      </Link>
      <h1 className="text-[32px] leading-[38px] font-extrabold tracking-[-0.02em]">New event</h1>
      {switcher}
      <p className="text-[15px] text-tf-text-2">
        The event gets its own address and branding. Rooms, speakers and sessions come next, and you can add an organizer right after
        saving.
      </p>
      <section className="tf-card p-6">
        <EventForm />
      </section>
    </div>
  );
}

const segItem =
  "inline-flex min-h-[var(--tap-min)] items-center gap-2 rounded-[9px] px-4 text-sm font-semibold text-tf-text-2 no-underline";
const segActive = "bg-tf-surface font-bold text-tf-text shadow-[0_1px_3px_rgba(0,0,0,0.12)]";
