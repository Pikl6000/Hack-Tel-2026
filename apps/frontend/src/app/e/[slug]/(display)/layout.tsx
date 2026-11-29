import { EventBrandStyle } from "@/components/tf/event-brand";
import { loadDisplayEvent } from "@/lib/event-context";
import styles from "./display/display.module.css";

export default async function DisplayLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const { event } = await loadDisplayEvent(slug);
  return (
    <>
      <EventBrandStyle color={event.brandColor} />
      <div className={`${styles.viewport} tf-brand`} data-theme="dark">
        {children}
      </div>
    </>
  );
}
