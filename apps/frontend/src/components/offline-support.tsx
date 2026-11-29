"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { useT } from "@/components/i18n";
import { WifiOff } from "lucide-react";

const canSave = (path: string) => /^\/e\/[^/]+\/(agenda|my|info)\/?$/.test(path);
const ANNOUNCED_KEY = "ba_offline_saved_announced";

export function OfflineSupport() {
  const path = usePathname();
  const [offline, setOffline] = useState(false);
  const announcedPath = useRef<string | null>(null);
  const { t } = useT();
  // The service-worker listener is set up once; read the toast text through a ref so it follows the language.
  const savedText = useRef(t("offline.saved"));
  useEffect(() => {
    savedText.current = t("offline.saved");
  }, [t]);

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  useEffect(() => {
    // Development bundles change continuously; only cache the production app.
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    let cancelled = false;
    const save = () => {
      if (!cancelled && navigator.onLine && canSave(path)) {
        navigator.serviceWorker.controller?.postMessage({ type: "SAVE_PAGE", path });
      }
    };
    const message = (event: MessageEvent) => {
      if (event.data?.type === "PAGE_SAVED" && event.data.path === path && announcedPath.current !== path) {
        announcedPath.current = path;
        let alreadyShown = false;
        try {
          alreadyShown = sessionStorage.getItem(ANNOUNCED_KEY) === "1";
          if (!alreadyShown) sessionStorage.setItem(ANNOUNCED_KEY, "1");
        } catch { /* ignore restricted storage */ }
        if (!alreadyShown) {
          toast.success(savedText.current, { id: "offline-saved", duration: 2500 });
        }
      }
      if (event.data?.type === "PAGES_CLEARED") {
        announcedPath.current = null;
        try {
          sessionStorage.removeItem(ANNOUNCED_KEY);
        } catch { /* ignore restricted storage */ }
        save();
      }
    };
    navigator.serviceWorker.addEventListener("message", message);
    navigator.serviceWorker.addEventListener("controllerchange", save);
    window.addEventListener("online", save);
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then(() => navigator.serviceWorker.ready)
      .then(save)
      .catch(() => { /* Browsing still works when offline storage is unavailable. */ });
    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener("message", message);
      navigator.serviceWorker.removeEventListener("controllerchange", save);
      window.removeEventListener("online", save);
    };
  }, [path]);

  useEffect(() => {
    // Bypass prefetched Next.js routes offline so saved documents are used.
    const navigate = (event: MouseEvent) => {
      if (navigator.onLine || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element).closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href);
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.hash)) return;
      event.preventDefault();
      event.stopPropagation();
      location.assign(url.href);
    };
    document.addEventListener("click", navigate, true);
    return () => document.removeEventListener("click", navigate, true);
  }, []);

  if (!offline) return null;
  return (
    <div role="status" className="border-b border-tf-warning-line bg-tf-warning-bg text-tf-warning-text">
      <p className="tf-container flex items-start gap-2 py-2.5 text-sm">
        <WifiOff className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{t("offline.banner")}</span>
      </p>
    </div>
  );
}
