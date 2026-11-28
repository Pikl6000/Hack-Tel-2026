import { LoginForm } from "@/components/login-form";
import { loadEvent } from "@/lib/event-context";

export default async function LoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ next?: string }>;
}) {
  const { slug } = await params;
  const { event } = await loadEvent(slug);
  const raw = (await searchParams).next;
  const next = raw && raw.startsWith("/") && !raw.startsWith("//") ? raw : `/e/${slug}/my`;

  return (
    <div className="mx-auto max-w-sm space-y-6 py-6">
      <div className="space-y-1 text-center">
        <h1 className="text-2xl font-bold tracking-tight">Sign in to {event.name}</h1>
        <p className="text-sm text-muted-foreground">No app, no password — just your e-mail.</p>
      </div>
      <LoginForm next={next} />
    </div>
  );
}
