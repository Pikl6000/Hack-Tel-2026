import Link from "next/link";
import { CheckCircle2, Circle, Plus } from "lucide-react";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

type Step = {
  label: string;
  count: string;
  detail: string;
  done: boolean;
  href: string;
  action: string;
};

/**
 * Next steps for a freshly created event: rooms → sessions → organizer.
 * Each step shows its count and a direct link; the first unfinished step is highlighted.
 */
export function SetupChecklist({ slug, rooms, sessions, organizers }: { slug: string; rooms: number; sessions: number; organizers: number }) {
  const steps: Step[] = [
    {
      label: "Rooms",
      count: plural(rooms, "room"),
      detail: rooms === 0 ? "Sessions are scheduled in rooms, so add one first." : "Where sessions take place.",
      done: rooms > 0,
      href: `/admin/events/${slug}/program?tab=rooms${rooms === 0 ? "&new=room" : ""}`,
      action: rooms === 0 ? "Add a room" : "Manage rooms",
    },
    {
      label: "Sessions",
      count: plural(sessions, "session"),
      detail:
        rooms === 0
          ? "Add a room first, then build the agenda attendees will see."
          : sessions === 0
            ? "Build the agenda attendees will see."
            : "The agenda attendees see.",
      done: sessions > 0,
      href: `/admin/events/${slug}/program?tab=sessions`,
      action: sessions === 0 ? "Add a session" : "Manage sessions",
    },
    {
      label: "Organizer",
      count: plural(organizers, "organizer"),
      detail: organizers === 0 ? "Organizers run the event day and post announcements." : "Runs the event day and posts announcements.",
      done: organizers > 0,
      href: "#roles-title",
      action: organizers === 0 ? "Add an organizer" : "Manage people",
    },
  ];

  if (steps.every((step) => step.done)) return null;
  const next = steps.findIndex((step) => !step.done);

  return (
    <section className="tf-card flex flex-col gap-4" aria-labelledby="setup-title">
      <div className="flex flex-col gap-1">
        <span className="tf-overline">Setup</span>
        <h2 id="setup-title" className="text-xl leading-[26px] font-bold">
          Next steps
        </h2>
        <p className="text-[13px] text-tf-text-2">Finish the setup so attendees see a complete event.</p>
      </div>
      <ol className="flex flex-col gap-3">
        {steps.map((step, i) => (
          <li
            key={step.label}
            aria-current={i === next ? "step" : undefined}
            className={`flex flex-col gap-3 rounded-[12px] border p-4 min-[560px]:flex-row min-[560px]:items-center ${
              i === next ? "border-tf-line-strong bg-tf-surface-2" : "border-tf-line"
            }`}
          >
            <div className="flex min-w-0 flex-1 items-start gap-3">
              {step.done ? (
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-tf-success-text" aria-hidden />
              ) : (
                <Circle className="mt-0.5 size-5 shrink-0 text-tf-text-3" aria-hidden />
              )}
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-[15px] leading-5 font-semibold">
                  {step.label} <span className="ml-1 text-[13px] font-normal text-tf-text-3 tabular-nums">{step.count}</span>
                </span>
                <span className="text-[13px] leading-[18px] text-tf-text-2">{step.detail}</span>
              </div>
            </div>
            <Link
              href={step.href}
              className={`tf-btn self-stretch min-[560px]:self-auto ${i === next ? "tf-btn--primary" : "tf-btn--ghost"}`}
            >
              {i === next && <Plus aria-hidden />} {step.action}
              <span className="sr-only"> — {step.label}</span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
