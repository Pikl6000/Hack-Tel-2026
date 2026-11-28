import type { Metadata } from "next";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { loadDisplayEvent } from "@/lib/event-context";
import { DisplayBoard } from "./display-board";

export const metadata: Metadata = { title: "Now & next | Venue display" };

export default async function DisplayPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ demo?: string | string[] }>;
}) {
  const { slug } = await params;
  const [initial, { demo }, requestHeaders] = await Promise.all([
    loadDisplayEvent(slug),
    searchParams,
    headers(),
  ]);

  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "localhost:3000";
  const protocol = requestHeaders.get("x-forwarded-proto") ?? "http";
  const eventPath = `/e/${encodeURIComponent(slug)}`;
  const eventUrl = `${protocol}://${host}${eventPath}`;
  const qr = (url: string) => QRCode.toDataURL(url, { width: 320, margin: 4 });
  const [event, gallery, feedback] = await Promise.all([
    qr(eventUrl),
    qr(`${eventUrl}/gallery`),
    qr(`${eventUrl}/my`),
  ]);

  return <DisplayBoard key={slug} initial={initial} showDemo={demo === "1"} codes={{ event, gallery, feedback }} />;
}
