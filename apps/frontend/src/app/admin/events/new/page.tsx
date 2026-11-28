import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { EventForm } from "@/components/admin/event-form";
import { requireAdminPage } from "@/lib/admin-context";

export default async function NewEventPage() {
  await requireAdminPage("/admin/events/new");
  return (
    <div className="tf-container flex max-w-[720px] flex-col gap-5 py-6 min-[900px]:py-8">
      <Link href="/admin" className="tf-link self-start">
        <ArrowLeft className="mr-1 size-4" aria-hidden /> All events
      </Link>
      <h1 className="text-[32px] leading-[38px] font-extrabold tracking-[-0.02em]">New event</h1>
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
