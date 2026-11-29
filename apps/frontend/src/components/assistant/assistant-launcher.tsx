"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { MessageCirclePlus, Sparkles } from "lucide-react";
import { CHAT_MAX_MESSAGE, type ChatCardView, type ChatResponse } from "@hacktel/shared";
import { ChatPanel } from "@/components/chat/chat-panel";
import { useChat } from "@/components/chat/use-chat";
import { useT } from "@/components/i18n";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { AssistantCards } from "./assistant-cards";

/**
 * Attendee AI assistant (#23): a floating "Ask" button on every event page that
 * opens the chat in a sheet (full screen on phones, side panel on desktop).
 * Backend: POST /api/chat (docs/AI_CHAT.md). Signed-out visitors get a sign-in hint.
 */
export function AssistantLauncher({ slug, eventName, userKey }: { slug: string; eventName: string; userKey: string | null }) {
  const { t } = useT();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const chat = useChat<ChatResponse, ChatCardView[]>({
    endpoint: "/api/chat",
    storageKey: `ba_chat:${slug}:${userKey ?? "anon"}`,
    toExtra: (r) => r.cards,
  });

  // The sign-in pages have their own focus, and the organizer's "Edit with AI" page is a chat already.
  if (pathname?.includes("/login") || /\/admin\/ai\/?$/.test(pathname ?? "")) return null;

  const close = () => setOpen(false);
  // On phones the gallery has its own floating "Share a photo" button (photo-upload.tsx,
  // 96px from the bottom, 56px high); sit above it instead of covering it.
  const raised = /\/gallery\/?$/.test(pathname ?? "");
  const loginHref = `/e/${encodeURIComponent(slug)}/login?next=${encodeURIComponent(pathname ?? `/e/${slug}`)}`;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className={cn(
          "tf-btn tf-btn--primary fixed right-4 z-40 h-12 rounded-full px-4 shadow-lg print:hidden min-[900px]:right-6 min-[900px]:bottom-6",
          raised ? "bottom-[calc(164px+env(safe-area-inset-bottom))]" : "bottom-[calc(var(--bottomnav-height)+16px+env(safe-area-inset-bottom))]",
        )}
      >
        <Sparkles aria-hidden />
        {t("chat.open")}
      </button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full gap-0 bg-tf-bg p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[440px]">
          <div className="flex items-start gap-3 border-b border-tf-line bg-tf-surface py-3 pr-14 pl-4">
            <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-tf-accent-subtle text-tf-accent-text" aria-hidden>
              <Sparkles className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <SheetTitle className="text-base font-extrabold text-tf-text">{t("chat.title")}</SheetTitle>
              <SheetDescription className="truncate text-xs text-tf-text-3">{eventName}</SheetDescription>
            </div>
            {chat.messages.length > 0 && (
              <button type="button" className="tf-btn tf-btn--quiet h-9 px-3 text-sm" onClick={chat.reset}>
                <MessageCirclePlus aria-hidden />
                {t("chat.new")}
              </button>
            )}
          </div>

          <ChatPanel
            messages={chat.messages}
            pending={chat.pending}
            error={chat.error}
            failed={chat.failed}
            onSend={chat.send}
            onRetry={chat.retry}
            maxLength={CHAT_MAX_MESSAGE}
            onNavigate={close}
            intro={
              <div className="space-y-1">
                <p className="text-[17px] font-bold text-tf-text">{t("chat.hello")}</p>
                <p className="text-sm text-tf-text-2">{t("chat.intro")}</p>
              </div>
            }
            suggestions={[t("chat.s.now"), t("chat.s.recommend"), t("chat.s.next"), t("chat.s.gettingHere")]}
            renderExtra={(m) => (m.extra?.length ? <AssistantCards cards={m.extra} onNavigate={close} /> : null)}
            footer={
              userKey ? undefined : (
                <Link className="tf-btn tf-btn--primary tf-btn--block" href={loginHref} onClick={close}>
                  {t("chat.signInCta")}
                </Link>
              )
            }
            note={userKey ? t("chat.disclaimer") : undefined}
          />
        </SheetContent>
      </Sheet>
    </>
  );
}
