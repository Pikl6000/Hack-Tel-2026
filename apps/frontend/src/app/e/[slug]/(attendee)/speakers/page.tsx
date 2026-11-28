import { SpeakersView } from "@/components/speakers/speakers-view";
import { loadEvent } from "@/lib/event-context";

export default async function SpeakersPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { speakers, sessions, tracks } = await loadEvent(slug);

  return (
    <SpeakersView
      slug={slug}
      speakers={speakers}
      tracks={tracks}
      sessions={sessions.map(({ id, title, start, end, trackId, speakerIds }) => ({ id, title, start, end, trackId, speakerIds }))}
    />
  );
}
