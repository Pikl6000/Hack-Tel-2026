import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import type { EventResponse, SessionsResponse } from "@hacktel/shared";
import { ProgramEditor } from "@/components/admin/program-editor";
import { BackendError, api } from "@/lib/api";
import { requireAdminPage } from "@/lib/admin-context";

export default async function AdminProgramPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string; new?: string }>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  await requireAdminPage(`/admin/events/${slug}/program`);
  const path = `/api/events/${encodeURIComponent(slug)}`;
  let data: [EventResponse, SessionsResponse];
  try {
    data = await Promise.all([api<EventResponse>(path), api<SessionsResponse>(`${path}/sessions`)]);
  } catch (e) {
    if (e instanceof BackendError && e.status === 404) notFound();
    throw e;
  }
  const [details, { sessions }] = data;

  return (
    <div className="tf-container flex flex-col gap-5 py-6 min-[900px]:py-8">
      <Link href={`/admin/events/${slug}`} className="tf-link self-start">
        <ArrowLeft className="mr-1 size-4" aria-hidden /> {details.event.name} settings
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="tf-overline">/e/{slug}</span>
          <h1 className="text-[32px] leading-[38px] font-extrabold tracking-[-0.02em]">Program</h1>
        </div>
        <Link href={`/e/${slug}/agenda`} className="tf-btn tf-btn--ghost">
          <ArrowUpRight aria-hidden /> View agenda
        </Link>
      </div>
      <ProgramEditor slug={slug} program={{ ...details, sessions }} initialTab={query.tab} startNewRoom={query.new === "room"} />
    </div>
  );
}
