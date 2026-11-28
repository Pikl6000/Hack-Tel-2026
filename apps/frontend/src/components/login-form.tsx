"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Info, Mail } from "lucide-react";

const DEMO = [
  { email: "jana@techforward.example", label: "Jana · internal attendee", short: "Attendee" },
  { email: "alex@guest.example", label: "Alex · international guest", short: "Guest" },
  { email: "petra@techforward.example", label: "Petra · organizer", short: "Organizer" },
];

export function LoginForm({ next, slug }: { next: string; slug: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [needsName, setNeedsName] = useState(false);
  const [busy, setBusy] = useState(false);

  // Quick demo accounts pass withName=false: they always exist, and an empty name from the
  // register step would make the backend reject the login (422).
  async function submit(addr = email, withName = true) {
    setBusy(true);
    try {
      const trimmed = name.trim();
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: addr, name: withName && needsName && trimmed ? trimmed : undefined, eventSlug: slug }),
      });
      const body = await res.json();
      if (res.status === 404 && body.details?.needsName) {
        setNeedsName(true);
        toast("New here? Tell us your name to register.");
        return;
      }
      if (!res.ok) throw new Error(body.error);
      toast.success(`Welcome, ${body.attendee.name.split(" ")[0]}!`);
      router.push(next);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }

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
          <Mail aria-hidden /> {needsName ? "Register and continue" : "Send me a sign-in link"}
        </button>
        <p className="text-[13px] leading-[18px] text-tf-text-3">
          No password. In demo mode the e-mail link is skipped and you are signed in right away. Colleagues with a Microsoft 365
          account will be able to use “Sign in with Microsoft” once the tenant is connected.
        </p>
      </form>

      <div className="mt-auto flex flex-col gap-2 border-t border-tf-line pt-3.5">
        <span className="tf-overline">Quick demo accounts</span>
        <div className="grid grid-cols-3 gap-2">
          {DEMO.map((d) => (
            <button
              key={d.email}
              type="button"
              disabled={busy}
              onClick={() => submit(d.email, false)}
              title={d.email}
              aria-label={`Sign in as ${d.label}`}
              className="flex min-h-11 items-center justify-center rounded-[12px] bg-tf-sunken px-2 text-[13px] font-bold text-tf-text hover:bg-tf-line disabled:opacity-50"
            >
              {d.short}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
