"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Info, Mail } from "lucide-react";

export function LoginForm({ next, slug }: { next: string; slug: string }) {
  const [sentTo, setSentTo] = useState<{ email: string; minutes: number } | null>(null);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [needsName, setNeedsName] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    try {
      const trimmed = name.trim();
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, name: needsName && trimmed ? trimmed : undefined, eventSlug: slug, next }),
      });
      const body = await res.json();
      if (res.status === 404 && body.details?.needsName) {
        setNeedsName(true);
        toast("New here? Tell us your name to register.");
        return;
      }
      if (!res.ok) throw new Error(body.error);
      setSentTo({ email: email.trim(), minutes: body.expiresInMinutes });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  if (sentTo) return (
    <div className="flex flex-col gap-4" role="status">
      <Mail aria-hidden className="size-8 text-tf-magenta" />
      <h2 className="text-2xl font-bold">Check your e-mail</h2>
      <p className="break-words text-tf-text-2">We sent a sign-in link to <strong>{sentTo.email}</strong>. It expires in {sentTo.minutes} minutes and works once.</p>
      <p className="text-sm text-tf-text-3">Check your spam folder too. Open the link and confirm sign-in to continue.</p>
      <button type="button" className="tf-btn tf-btn--secondary" onClick={() => setSentTo(null)}>Try again or use another e-mail</button>
    </div>
  );

  const input =
    "h-[52px] w-full rounded-[12px] border-[1.5px] border-tf-line-strong bg-tf-surface px-3.5 text-base font-medium text-tf-text placeholder:font-normal placeholder:text-tf-text-3 focus-visible:border-tf-text";

  return (
    <div className="flex flex-1 flex-col gap-6">
      <form
        className="flex flex-col gap-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label htmlFor="email" className="text-sm font-bold">
          Work or personal e-mail
        </label>
        <input
          id="email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@company.com"
          className={input}
        />
        {needsName && (
          <>
            <label htmlFor="name" className="text-sm font-bold">
              Full name
            </label>
            <input id="name" required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className={input} />
            <p className="tf-conflict" role="status">
              <Info aria-hidden />
              <span>We don’t know this e-mail yet. Add your name and we’ll register you.</span>
            </p>
          </>
        )}
        <button type="submit" className="tf-btn tf-btn--primary tf-btn--lg tf-btn--block" disabled={busy}>
          <Mail aria-hidden /> {busy ? "Sending…" : needsName ? "Register and send link" : "Send me a sign-in link"}
        </button>
        <p className="text-[13px] leading-[18px] text-tf-text-3">
          No password. We’ll e-mail you a private sign-in link. You are signed in only after opening and confirming it.
        </p>
      </form>

    </div>
  );
}
