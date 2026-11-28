"use client";

import { useState } from "react";
import { toast } from "sonner";
import { LogIn } from "lucide-react";
import { Field, inputClass } from "./fields";

export function AdminLoginForm({ next }: { next: string }) {
  const [sentTo, setSentTo] = useState<{ email: string; minutes: number } | null>(null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(addr: string) {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: addr, next }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      setSentTo({ email: addr.trim(), minutes: body.expiresInMinutes });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  if (sentTo) return (
    <div className="flex flex-col gap-4" role="status">
      <h2 className="text-xl font-bold">Check your e-mail</h2>
      <p className="break-words text-tf-text-2">We sent a sign-in link to <strong>{sentTo.email}</strong>. It expires in {sentTo.minutes} minutes and works once.</p>
      <button type="button" className="tf-btn tf-btn--secondary" onClick={() => setSentTo(null)}>Try again or use another e-mail</button>
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      <form
        className="flex flex-col gap-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          submit(email);
        }}
      >
        <Field id="admin-email" label="Admin e-mail">
          <input
            id="admin-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            className={inputClass}
          />
        </Field>
        <button type="submit" className="tf-btn tf-btn--primary tf-btn--lg tf-btn--block" disabled={busy}>
          <LogIn aria-hidden /> {busy ? "Sending…" : "Send me a sign-in link"}
        </button>
        <p className="text-[13px] leading-[18px] text-tf-text-3">
          Only platform admins can sign in here. We’ll e-mail you a private link to verify your address.
        </p>
      </form>
    </div>
  );
}
