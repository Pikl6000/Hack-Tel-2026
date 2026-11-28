import { redirect } from "next/navigation";
import type { EventsResponse } from "@hacktel/shared";
import { api } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function Root() {
  const { events } = await api<EventsResponse>("/api/events");
  redirect(`/e/${events[0].slug}`);
}
