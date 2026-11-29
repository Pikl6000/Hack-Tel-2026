import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/brand/logo";
import { AdminLoginForm } from "@/components/admin/admin-login-form";
import { loadAdmin } from "@/lib/admin-context";

export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const raw = (await searchParams).next;
  const next = raw && (raw === "/admin" || raw.startsWith("/admin/")) && !raw.includes("\\") ? raw : "/admin";
  if (await loadAdmin()) redirect(next);

  return (
    <div className="tf-container flex justify-center py-10 min-[900px]:py-16">
      <section className="tf-card flex w-full max-w-[440px] flex-col gap-5 p-6" aria-labelledby="admin-login-title">
        <div className="flex flex-col gap-1">
          <BrandLogo className="mb-2" />
          <h1 id="admin-login-title" className="text-[28px] leading-[34px] font-extrabold tracking-[-0.02em]">
            Platform admin
          </h1>
          <p className="text-[15px] text-tf-text-2">Create events and decide who runs them.</p>
        </div>
        <AdminLoginForm next={next} />
      </section>
    </div>
  );
}
