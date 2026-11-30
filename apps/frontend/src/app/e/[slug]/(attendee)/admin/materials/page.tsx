import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { OrganizerOnly } from "@/components/admin/organizer-only";
import { MaterialList, MaterialUpload } from "@/components/materials/material-list";
import { loadEventAccess, loadMaterials } from "@/lib/event-context";
import { getT } from "@/lib/i18n/server";

/** Organizer & platform admin: event-wide presentations and materials of the event (#125, O-24 / P-26). */
export default async function AdminMaterialsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, sessions, me, isOrganizer } = await loadEventAccess(slug);
  if (!isOrganizer) {
    if (!me) redirect(`/e/${slug}/login?next=${encodeURIComponent(`/e/${slug}/admin/materials`)}`);
    return <OrganizerOnly slug={slug} eventName={event.name} name={me.name} email={me.email} role={me.role} next={`/e/${slug}/admin/materials`} />;
  }
  const [materials, tr] = await Promise.all([loadMaterials(slug), getT()]);
  const { t } = tr;
  const uploadSessions = sessions
    .filter((s) => s.type !== "break")
    .map((s) => ({ id: s.id, title: s.title }));
  const sessionTitles = Object.fromEntries(uploadSessions.map((s) => [s.id, s.title]));

  return (
    <div className="tf-container flex flex-col gap-6 py-6 min-[900px]:py-8">
      <div className="flex flex-col gap-2">
        <Link href={`/e/${slug}/admin`} className="tf-link self-start text-sm">
          <ArrowLeft aria-hidden className="size-4" /> Event control
        </Link>
        <span className="text-xs font-extrabold tracking-[0.08em] text-tf-accent-text uppercase">Organizer</span>
        <h1 className="text-[32px] leading-[38px] font-extrabold tracking-[-0.02em] min-[900px]:text-[36px] min-[900px]:leading-[42px]">
          {t("materials.organizerTitle")}
        </h1>
        <p className="max-w-[640px] text-[15px] text-tf-text-2">{t("materials.organizerText")}</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <MaterialUpload slug={slug} sessions={uploadSessions} />
        <span className="text-sm text-tf-text-3">{t("materials.hint")}</span>
      </div>

      <MaterialList
        materials={materials}
        isOrganizer
        showSession
        sessionTitles={sessionTitles}
        emptyText={t("materials.emptyAdmin")}
      />
    </div>
  );
}
