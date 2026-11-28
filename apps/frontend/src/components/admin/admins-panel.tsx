"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ShieldPlus, Trash2 } from "lucide-react";
import type { AdminMe } from "@hacktel/shared";
import { Field, inputClass } from "./fields";

/** List of platform admins, add another one, remove anyone except yourself. */
export function AdminsPanel({ admins, meId }: { admins: AdminMe[]; meId: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/admin/admins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, name }),
      });
      const body = await res.json();
      if (!res.ok) return toast.error(body.error === "Validation failed" ? "Enter a valid e-mail and name" : body.error);
      toast.success(`${body.admin.name} can now sign in to /admin`);
      setEmail("");
      setName("");
      router.refresh();
    } catch {
      toast.error("Could not reach the server");
    } finally {
      setBusy(false);
    }
  }

  async function remove(admin: AdminMe) {
    if (!window.confirm(`Remove ${admin.name} (${admin.email}) as admin?`)) return;
    try {
      const res = await fetch(`/api/admin/admins/${admin.id}`, { method: "DELETE" });
      if (!res.ok) return toast.error((await res.json()).error ?? "Could not remove the admin");
      toast.success(`${admin.name} is no longer an admin`);
      router.refresh();
    } catch {
      toast.error("Could not reach the server");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col divide-y divide-tf-line rounded-[16px] border border-tf-line">
        {admins.map((a) => (
          <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-[15px] font-semibold">
                {a.name}
                {a.id === meId && <span className="ml-2 text-xs font-semibold text-tf-text-3">You</span>}
              </span>
              <span className="truncate text-[13px] text-tf-text-3">{a.email}</span>
            </div>
            {a.id !== meId && (
              <button type="button" className="tf-iconbtn" aria-label={`Remove ${a.name} as admin`} onClick={() => remove(a)}>
                <Trash2 aria-hidden />
              </button>
            )}
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="flex flex-col gap-3">
        <Field id="adm-email" label="New admin e-mail">
          <input id="adm-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
        </Field>
        <Field id="adm-name" label="Name">
          <input id="adm-name" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
        </Field>
        <button type="submit" className="tf-btn tf-btn--secondary min-h-12" disabled={busy}>
          <ShieldPlus aria-hidden /> {busy ? "Adding…" : "Add admin"}
        </button>
      </form>
    </div>
  );
}
