"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export function VerifySignIn() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const initialized = useRef(false);
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    const value = new URLSearchParams(window.location.hash.slice(1)).get("token");
    // Remove the secret from browser history; fragments never reach the server/access logs.
    window.history.replaceState(null, "", window.location.pathname);
    if (value && /^[a-f0-9]{64}$/.test(value)) setToken(value);
    else setError("This sign-in link is incomplete. Request a new link.");
  }, []);

  async function confirm() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/verify", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Sign-in failed. Please request a new link.");
      setToken(null);
      router.replace(body.next);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in failed. Please try again.");
      setBusy(false);
    }
  }

  return <div className="flex flex-col gap-4">
    <h1 className="text-2xl font-bold">Confirm sign-in</h1>
    <p className="text-tf-text-2">Continue only if you requested this sign-in e-mail. Your link works once and expires after 15 minutes.</p>
    {error && <p role="alert" className="text-tf-text">{error}</p>}
    {token && <button className="tf-btn tf-btn--primary tf-btn--lg tf-btn--block" disabled={busy} onClick={confirm}>{busy ? "Signing in…" : "Confirm sign-in"}</button>}
    <Link href="/" className="tf-btn tf-btn--secondary">Back to events</Link>
    <Link href="/admin/login" className="text-sm underline">Platform admin sign-in</Link>
  </div>;
}
