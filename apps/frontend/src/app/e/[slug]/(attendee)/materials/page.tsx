import { FileText } from "lucide-react";
import { MaterialList } from "@/components/materials/material-list";
import { loadEvent, loadMaterials } from "@/lib/event-context";
import { getT } from "@/lib/i18n/server";

/** Attendee overview of every file of the event (#125, O-24 / P-26). */
export default async function MaterialsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, sessions, me } = await loadEvent(slug);
  const [materials, tr] = await Promise.all([loadMaterials(slug), getT()]);
  const { t } = tr;
  const isOrganizer = me?.role === "organizer" && me.eventId === event.id;
  const sessionTitles = Object.fromEntries(sessions.map((s) => [s.id, s.title]));

  return (
    <div className="tf-container flex flex-col gap-6 py-6 min-[900px]:py-8">
      <div className="flex flex-col gap-2">
        <span className="inline-flex items-center gap-2 text-xs font-extrabold tracking-[0.08em] text-tf-accent-text uppercase">
          <FileText className="size-4" aria-hidden /> {t("materials.title")}
        </span>
        <h1 className="text-[32px] leading-[38px] font-extrabold tracking-[-0.02em] min-[900px]:text-[36px] min-[900px]:leading-[42px]">
          {t("materials.all")}
        </h1>
      </div>

      <MaterialList materials={materials} isOrganizer={isOrganizer} showSession sessionTitles={sessionTitles} />
    </div>
  );
}
