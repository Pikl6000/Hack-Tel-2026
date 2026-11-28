"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useT } from "@/components/i18n";

/** Marker for the "incomplete link" error, translated at render time. */
const INCOMPLETE = "__incomplete__";

export function VerifySignIn() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const initialized = useRef(false);
  const { t } = useT();
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    const value = new URLSearchParams(window.location.hash.slice(1)).get("token");
    // Remove the secret from browser history; fragments never reach the server/access logs.
    window.history.replaceState(null, "", window.location.pathname);
    if (value && /^[a-f0-9]{64}$/.test(value)) setToken(value);
    else setError(INCOMPLETE);
  }, []);

  async function confirm() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/verify", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? t("verify.failedNew"));
      setToken(null);
      router.replace(body.next);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("verify.failed"));
      setBusy(false);
    }
  }

  return <div className="flex flex-col gap-4">
    <h1 className="text-2xl font-bold">{t("verify.title")}</h1>
    <p className="text-tf-text-2">{t("verify.text")}</p>
    {error && <p role="alert" className="text-tf-text">{error === INCOMPLETE ? t("verify.incomplete") : error}</p>}
    {token && <button className="tf-btn tf-btn--primary tf-btn--lg tf-btn--block" disabled={busy} onClick={confirm}>{busy ? t("verify.busy") : t("verify.confirm")}</button>}
    <Link href="/" className="tf-btn tf-btn--secondary">{t("verify.back")}</Link>
    <Link href="/admin/login" className="text-sm underline">{t("verify.admin")}</Link>
  </div>;
}
