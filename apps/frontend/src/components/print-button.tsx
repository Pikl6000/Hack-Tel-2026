"use client";

import { Printer } from "lucide-react";

export function PrintButton({ label = "Print door signs" }: { label?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className="tf-btn tf-btn--primary print:hidden">
      <Printer aria-hidden />
      {label}
    </button>
  );
}
