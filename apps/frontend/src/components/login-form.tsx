"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const DEMO = [
  { email: "jana@techforward.example", label: "Jana · internal attendee" },
  { email: "alex@guest.example", label: "Alex · international guest" },
  { email: "petra@techforward.example", label: "Petra · organizer" },
];

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [needsName, setNeedsName] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(addr = email) {
    setBusy(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: addr, name: needsName ? name : undefined }),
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

  return (
    <div className="space-y-6">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="email">E-mail</Label>
          <Input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
        </div>
        {needsName && (
          <div className="space-y-1.5">
            <Label htmlFor="name">Full name</Label>
            <Input id="name" required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </div>
        )}
        <Button type="submit" className="w-full" size="lg" disabled={busy}>
          {needsName ? "Register & continue" : "Send me a sign-in link"}
        </Button>
        <p className="text-xs text-muted-foreground">
          Demo mode: the link is skipped and you are signed in right away. Microsoft 365 colleagues will use “Sign in with
          Microsoft” once the tenant is connected.
        </p>
      </form>

      <div className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Demo accounts</p>
        <div className="grid gap-2">
          {DEMO.map((d) => (
            <Button key={d.email} variant="outline" disabled={busy} onClick={() => submit(d.email)} className="justify-start">
              {d.label}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}
