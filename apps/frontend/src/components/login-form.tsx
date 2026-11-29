"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Info, Mail } from "lucide-react";
import { useT } from "@/components/i18n";

export function LoginForm({ next, slug }: { next: string; slug: string }) {
  const [sentTo, setSentTo] = useState<{ email: string; minutes: number } | null>(null);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [needsName, setNeedsName] = useState(false);
  const [busy, setBusy] = useState(false);
  const { t } = useT();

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
        toast(t("login.newHere"));
        return;
      }
      if (!res.ok) throw new Error(body.error);
      setSentTo({ email: email.trim(), minutes: body.expiresInMinutes });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("login.failed"));
    } finally {
      setBusy(false);
    }
  }

  if (sentTo) return (
    <div className="flex flex-col gap-4" role="status">
      <Mail aria-hidden className="size-8 text-tf-accent-text" />
      <h2 className="text-2xl font-bold">{t("login.checkMail")}</h2>
      <p className="break-words text-tf-text-2">{t("login.sent", { email: sentTo.email, minutes: sentTo.minutes })}</p>
      <p className="text-sm text-tf-text-3">{t("login.spam")}</p>
      <button type="button" className="tf-btn tf-btn--secondary" onClick={() => setSentTo(null)}>{t("login.tryAgain")}</button>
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
          {t("login.email")}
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
              {t("login.name")}
            </label>
            <input id="name" required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className={input} />
            <p className="tf-conflict" role="status">
              <Info aria-hidden />
              <span>{t("login.unknown")}</span>
            </p>
          </>
        )}
        <button type="submit" className="tf-btn tf-btn--primary tf-btn--lg tf-btn--block" disabled={busy}>
          <Mail aria-hidden /> {busy ? t("login.sending") : needsName ? t("login.registerSend") : t("login.send")}
        </button>
        <p className="text-[13px] leading-[18px] text-tf-text-3">
          {t("login.noPassword")}
        </p>
      </form>

    </div>
  );
}
