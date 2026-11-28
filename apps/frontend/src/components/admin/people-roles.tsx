"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Search, UserPlus } from "lucide-react";
import type { AttendeeRole, Person } from "@hacktel/shared";
import { Field, inputClass } from "./fields";

const ROLES: { value: AttendeeRole; label: string }[] = [
  { value: "organizer", label: "Organizer" },
  { value: "speaker", label: "Speaker" },
  { value: "attendee", label: "Attendee" },
];
const LIMIT = 25;

/** Admin: who is in the event and with which role; add someone (e.g. the first organizer of a new event). */
export function PeopleRoles({ slug, people }: { slug: string; people: Person[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<AttendeeRole>("organizer");
  const [adding, setAdding] = useState(false);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? people.filter((p) => p.name.toLowerCase().includes(q) || p.email.toLowerCase().includes(q)) : people;
  }, [people, query]);
  const organizers = people.filter((p) => p.role === "organizer").length;

  async function changeRole(person: Person, next: AttendeeRole) {
    setSaving(person.id);
    try {
      const res = await fetch(`/api/admin/events/${slug}/people/${person.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: next }),
      });
      if (!res.ok) return toast.error((await res.json()).error ?? "Could not change the role");
      toast.success(`${person.name} is now ${next === "speaker" ? "a speaker" : `an ${next}`}`);
      router.refresh();
    } catch {
      toast.error("Could not reach the server");
    } finally {
      setSaving(null);
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setAdding(true);
    try {
      const res = await fetch(`/api/admin/events/${slug}/people`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, name, role }),
      });
      const body = await res.json();
      if (!res.ok) return toast.error(body.error === "Validation failed" ? "Enter a valid e-mail and name" : body.error);
      toast.success(res.status === 201 ? `${body.person.name} added as ${role}` : `${body.person.name} is now ${role}`);
      setEmail("");
      setName("");
      router.refresh();
    } catch {
      toast.error("Could not reach the server");
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <form onSubmit={add} className="flex flex-col gap-3 rounded-[16px] bg-tf-surface-2 p-4">
        <h3 className="text-base font-bold">Add a person</h3>
        <p className="text-[13px] text-tf-text-2">
          They sign in on this event’s page with the e-mail. If the e-mail is already in the event, only the role changes.
        </p>
        <div className="grid gap-3 min-[640px]:grid-cols-2">
          <Field id="p-email" label="E-mail">
            <input id="p-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
          </Field>
          <Field id="p-name" label="Full name">
            <input id="p-name" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
          </Field>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <Field id="p-role" label="Role" className="flex-[1_1_160px]">
            <select id="p-role" value={role} onChange={(e) => setRole(e.target.value as AttendeeRole)} className={inputClass}>
              {ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </Field>
          <button type="submit" className="tf-btn tf-btn--secondary min-h-12 flex-[1_1_160px]" disabled={adding}>
            <UserPlus aria-hidden /> {adding ? "Adding…" : "Add person"}
          </button>
        </div>
      </form>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-base font-bold">
            People <span className="font-semibold text-tf-text-3 tabular-nums">({people.length})</span>
          </h3>
          <span className="text-[13px] text-tf-text-3">
            {organizers} {organizers === 1 ? "organizer" : "organizers"}
          </span>
        </div>
        {organizers === 0 && (
          <p className="tf-conflict" role="status">
            <span>No organizer yet. Add one so somebody can run this event.</span>
          </p>
        )}
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-tf-text-3" aria-hidden />
          <input
            type="search"
            aria-label="Search people by name or e-mail"
            placeholder="Search by name or e-mail"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className={`${inputClass} pl-10`}
          />
        </div>
        {matches.length === 0 ? (
          <p className="py-4 text-center text-sm text-tf-text-3">{people.length ? "Nobody matches the search." : "Nobody in this event yet."}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-tf-line rounded-[16px] border border-tf-line">
            {matches.slice(0, LIMIT).map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-[15px] font-semibold">
                    {p.name}
                    {p.isExternal && <span className="ml-2 text-xs font-semibold text-tf-text-3">Guest</span>}
                  </span>
                  <span className="truncate text-[13px] text-tf-text-3">{p.email}</span>
                </div>
                <select
                  aria-label={`Role of ${p.name}`}
                  value={p.role}
                  disabled={saving === p.id}
                  onChange={(e) => changeRole(p, e.target.value as AttendeeRole)}
                  className="h-11 rounded-[10px] border-[1.5px] border-tf-line-strong bg-tf-surface px-3 text-sm font-semibold text-tf-text focus-visible:border-tf-text"
                >
                  {ROLES.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </li>
            ))}
          </ul>
        )}
        {matches.length > LIMIT && (
          <p className="text-[13px] text-tf-text-3">
            Showing {LIMIT} of {matches.length}. Search to find someone else.
          </p>
        )}
      </div>
    </div>
  );
}
