import { ScanLine } from "lucide-react";
import { LoginForm } from "@/components/login-form";
import { HeroArt } from "@/components/tf/hero-art";
import { loadEvent } from "@/lib/event-context";
import { formatDate } from "@hacktel/shared";
import { getT } from "@/lib/i18n/server";

export default async function LoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ next?: string }>;
}) {
  const { slug } = await params;
  const { event, me } = await loadEvent(slug);
  const { t, locale } = await getT();
  const raw = (await searchParams).next;
  const next = raw && raw.startsWith("/") && !raw.startsWith("//") ? raw : `/e/${slug}/my`;

  return (
    <div className="flex min-h-[calc(100dvh-var(--topbar-height)-var(--bottomnav-height))] flex-col bg-tf-bg min-[900px]:min-h-[calc(100dvh-var(--topbar-height))] min-[900px]:flex-row min-[900px]:bg-tf-surface">
      {/* Dark welcome panel */}
      <section
        className="tf-hero flex flex-col justify-end gap-2.5 px-6 pt-10 pb-8 min-[900px]:flex-[1_1_520px] min-[900px]:gap-3.5 min-[900px]:px-14 min-[900px]:py-12"
      >
        <HeroArt size={460} style={{ right: "auto", left: -35, top: -150 }} className="min-[900px]:hidden" />
        <HeroArt size={720} style={{ right: -420, top: -200 }} className="hidden min-[900px]:block" />
        <div className="relative flex max-w-[520px] flex-col gap-2.5 min-[900px]:gap-3.5">
          <span className="text-[13px] font-semibold text-tf-text-2 min-[900px]:text-[15px]">
            {formatDate(event.start, event.timezone, locale)} · {event.venue.name}
          </span>
          <h1 className="text-[34px] leading-[38px] font-extrabold tracking-[-0.02em] min-[900px]:text-[56px] min-[900px]:leading-[60px] min-[900px]:tracking-[-0.03em]">
            {t("login.welcome")}
            <br />
            {t("login.getIn")}
          </h1>
          <p className="hidden text-[17px] leading-[26px] text-tf-text-2 min-[900px]:block">
            {t("login.sync", { event: event.name })}
          </p>
        </div>
      </section>

      {/* Sign-in sheet */}
      <section
        className="relative -mt-6 flex flex-1 flex-col rounded-t-[24px] border-t border-tf-line bg-tf-surface min-[900px]:border-t-0 px-5 pt-6 pb-5 min-[900px]:mt-0 min-[900px]:flex-[1_1_420px] min-[900px]:items-center min-[900px]:justify-center min-[900px]:rounded-none min-[900px]:px-8 min-[900px]:py-12"
      >
        <div className="flex w-full max-w-[420px] flex-1 flex-col min-[900px]:flex-none">
          <h2 className="mb-4 hidden text-[28px] leading-[34px] font-extrabold tracking-[-0.02em] min-[900px]:block">{t("login.title")}</h2>
          {me && (
            <p
              role="status"
              className="mb-4 rounded-[12px] border border-tf-line bg-tf-sunken px-3.5 py-2.5 text-sm text-tf-text-2"
            >
              Signed in as <strong className="text-tf-text">{me.name}</strong> ({me.email} · {me.role}). Enter another e-mail below to switch accounts.
            </p>
          )}
          {next.includes("checkin=1") && (
            <p
              role="status"
              className="mb-4 flex items-center gap-2.5 rounded-[12px] border border-tf-accent-subtle-line bg-tf-accent-subtle px-3.5 py-2.5 text-sm font-semibold text-tf-accent-text"
            >
              <ScanLine className="size-4 shrink-0" aria-hidden />
              <span>{t("login.checkinHint")}</span>
            </p>
          )}
          <LoginForm next={next} slug={slug} />
        </div>
      </section>
    </div>
  );
}
