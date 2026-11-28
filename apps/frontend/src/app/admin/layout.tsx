import type { Metadata } from "next";
import Link from "next/link";
import { AdminSignOut } from "@/components/admin/admin-sign-out";
import { ThemeToggle } from "@/components/theme-toggle";
import { loadAdmin } from "@/lib/admin-context";

export const metadata: Metadata = { title: "Platform admin · Beyond the Agenda" };
export const dynamic = "force-dynamic";

/** Shell for the platform admin: plain top bar (follows the theme), no event navigation. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await loadAdmin();
  return (
    <div className="tf-page">
      <header className="tf-topbar">
        <div className="tf-topbar__in">
          <Link href="/admin" className="tf-logo" aria-label="Platform admin home">
            <span className="tf-logo__mark">BA</span>
            <span>Platform admin</span>
          </Link>
          <div className="tf-topbar__actions">
            {admin && <span className="hidden text-sm text-tf-text-2 min-[640px]:inline">{admin.email}</span>}
            <ThemeToggle />
            {admin && <AdminSignOut />}
          </div>
        </div>
      </header>
      <main>{children}</main>
    </div>
  );
}
