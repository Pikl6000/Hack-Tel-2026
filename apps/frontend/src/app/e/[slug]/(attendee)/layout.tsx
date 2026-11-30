import { AlertTriangle } from "lucide-react";
import { AssistantLauncher } from "@/components/assistant/assistant-launcher";
import { BottomNav } from "@/components/nav-link";
import { LiveUpdates } from "@/components/live-updates";
import { SeatNotifications } from "@/components/seat-notifications";
import { EventBrandStyle } from "@/components/tf/event-brand";
import { TopBar } from "@/components/tf/top-bar";
import { TzProvider } from "@/components/tz";
import { bannerAnnouncement } from "@/lib/announcement-banner";
import { loadAnnouncements, loadEventAccess } from "@/lib/event-context";
import { getT } from "@/lib/i18n/server";

/**
 * Event shell: TF top bar, optional important-announcement strip, page content
 * (full-bleed — pages place their own `tf-container`), phone bottom nav.
 */
export default async function EventLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, me, admin } = await loadEventAccess(slug);
  // Not simply the first item: the feed lists pinned posts first (see bannerAnnouncement).
  const latest = bannerAnnouncement(await loadAnnouncements(slug));
  const { t } = await getT();
  const base = `/e/${slug}`;

  return (
    <TzProvider eventTz={event.timezone}>
      <EventBrandStyle color={event.brandColor} />
      <div className="tf-page tf-brand tf-event-shell print:bg-white print:pb-0">
        <TopBar
          base={base}
          slug={slug}
          eventName={event.name}
          logoUrl={event.logoUrl}
          me={me ? { name: me.name, role: me.role } : null}
          admin={admin ? { name: admin.name, email: admin.email } : null}
        />
        {latest && (
          <div className="border-b border-tf-warning-line bg-tf-warning-bg text-tf-warning-text print:hidden" role="status">
            <div className="tf-container flex items-start gap-2 py-2.5 text-sm">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-tf-warning-icon" aria-hidden />
              <p>
                <span className="tf-overline mr-2 !text-tf-warning-icon">{t("home.important")}</span>
                {latest.message}
              </p>
            </div>
          </div>
        )}
        {me && <SeatNotifications base={base} slug={slug} />}
        <LiveUpdates slug={slug} />
        <main>{children}</main>
        <BottomNav base={base} />
        <AssistantLauncher slug={slug} eventName={event.name} userKey={me?.id ?? null} />
      </div>
    </TzProvider>
  );
}
