"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/components/i18n";

export function CopyWifiButton({ password }: { password: string }) {
  const [copied, setCopied] = useState(false);
  const { t } = useT();

  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      toast.success(t("info.copiedToast"));
    } catch {
      toast.error(t("info.copyFailed"));
    }
  }

  return <button type="button" onClick={copy} className="tf-btn tf-btn--ghost tf-btn--block" aria-live="polite">{copied ? <Check aria-hidden /> : <Copy aria-hidden />}{copied ? t("info.copied") : t("info.copy")}</button>;
}
