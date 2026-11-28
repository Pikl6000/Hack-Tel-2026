import type { Metadata } from "next";
import { VerifySignIn } from "@/components/verify-sign-in";

export const metadata: Metadata = { title: "Confirm sign-in", referrer: "no-referrer", robots: { index: false, follow: false } };

export default function VerifyPage() {
  return <div className="tf-container flex justify-center py-10"><section className="tf-card w-full max-w-[440px] p-6"><VerifySignIn /></section></div>;
}
