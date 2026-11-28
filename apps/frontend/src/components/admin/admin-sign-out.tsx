"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";

export function AdminSignOut() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="tf-btn tf-btn--ghost"
      onClick={async () => {
        await fetch("/api/admin/logout", { method: "POST" });
        router.push("/admin/login");
        router.refresh();
      }}
    >
      <LogOut aria-hidden /> Sign out
    </button>
  );
}
