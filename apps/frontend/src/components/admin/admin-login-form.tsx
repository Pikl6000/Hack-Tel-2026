"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { LogIn } from "lucide-react";
import { Field, inputClass } from "./fields";

const DEMO_ADMIN = "admin@techforward.example";

export function AdminLoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(addr: string) {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: addr }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      toast.success(`Signed in as ${body.admin.name}`);
      router.push(next);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }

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
          <LogIn aria-hidden /> {busy ? "Signing in…" : "Sign in"}
        </button>
        <p className="text-[13px] leading-[18px] text-tf-text-3">
          Only platform admins can sign in here. The first admin is set with <code>ADMIN_EMAILS</code> on the server, and admins
          can add more. In demo mode there is no password.
        </p>
      </form>
      <div className="flex flex-col gap-2 border-t border-tf-line pt-3.5">
        <span className="tf-overline">Quick demo account</span>
        <button
          type="button"
          disabled={busy}
          onClick={() => submit(DEMO_ADMIN)}
          title={DEMO_ADMIN}
          className="flex min-h-11 items-center justify-center rounded-[12px] bg-tf-sunken px-2 text-[13px] font-bold text-tf-text hover:bg-tf-line disabled:opacity-50"
        >
          Platform admin
        </button>
      </div>
    </div>
  );
}
