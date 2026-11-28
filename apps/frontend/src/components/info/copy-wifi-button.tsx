"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";

export function CopyWifiButton({ password }: { password: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      toast.success("Wi-Fi password copied");
    } catch {
      toast.error("Could not copy the password. Select it to copy manually.");
    }
  }

  return <button type="button" onClick={copy} className="tf-btn tf-btn--ghost tf-btn--block" aria-live="polite">{copied ? <Check aria-hidden /> : <Copy aria-hidden />}{copied ? "Password copied" : "Copy password"}</button>;
}
