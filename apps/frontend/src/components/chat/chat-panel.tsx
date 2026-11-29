"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUp, RotateCcw, Sparkles } from "lucide-react";
import { useT } from "@/components/i18n";
import type { MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Markdown } from "./markdown";
import type { ChatError, ChatMessage } from "./use-chat";

const ERROR_TEXT: Record<ChatError, MessageKey> = {
  unavailable: "chat.error.unavailable",
  rate: "chat.error.rate",
  auth: "chat.error.auth",
  invalid: "chat.error.invalid",
  failed: "chat.error.failed",
};

export type ChatPanelProps<TExtra> = {
  messages: ChatMessage<TExtra>[];
  pending: boolean;
  error: ChatError | null;
  /** The message that failed; shown in the composer again so nothing typed is lost. */
  failed?: string | null;
  onSend: (text: string) => Promise<boolean> | boolean;
  onRetry?: () => void;
  /** Shown while the conversation is empty. */
  intro?: ReactNode;
  /** Starter questions while the conversation is empty. */
  suggestions?: string[];
  placeholder?: string;
  maxLength?: number;
  /** Extra content under an assistant message, e.g. answer cards. */
  renderExtra?: (message: ChatMessage<TExtra>) => ReactNode;
  /** Called when the user follows a link inside an answer (e.g. to close a sheet). */
  onNavigate?: () => void;
  /** Replaces the composer, e.g. a "Sign in" hint. */
  footer?: ReactNode;
  /** Small print under the composer, e.g. "Answers can be wrong". */
  note?: ReactNode;
  className?: string;
};

/**
 * Generic chat UI: message log, typing indicator, errors with retry and a
 * composer (Enter sends, Shift+Enter adds a line). Pair it with `useChat`.
 * It fills its container, so the caller decides where it lives (sheet, page, card).
 */
export function ChatPanel<TExtra>({
  messages,
  pending,
  error,
  failed,
  onSend,
  onRetry,
  intro,
  suggestions = [],
  placeholder,
  maxLength = 1000,
  renderExtra,
  onNavigate,
  footer,
  note,
  className,
}: ChatPanelProps<TExtra>) {
  const { t } = useT();
  const [text, setText] = useState("");
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Keep the newest message in view.
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages.length, pending, error]);

  // A failed question goes back into the composer.
  useEffect(() => {
    if (failed) setText((current) => current || failed);
  }, [failed]);

  async function submit(value: string) {
    if (pending || !value.trim()) return;
    setText("");
    const ok = await onSend(value);
    if (!ok) setText((current) => current || value);
    inputRef.current?.focus();
  }

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <div ref={logRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
        {messages.length === 0 && (
          <div className="space-y-4">
            {intro}
            {suggestions.length > 0 && !footer && (
              <div className="space-y-2">
                <p className="tf-overline">{t("chat.suggestions")}</p>
                <div className="flex flex-wrap gap-2">
                  {suggestions.map((s) => (
                    <button key={s} type="button" className="tf-chip !h-auto min-h-10 max-w-full py-2 text-left !whitespace-normal" disabled={pending} onClick={() => submit(s)}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div role="log" aria-live="polite" aria-label={t("chat.log")} className="space-y-4">
          {messages.map((m) =>
            m.role === "user" ? (
              <div key={m.id} className="flex justify-end">
                <p className="max-w-[85%] rounded-2xl rounded-br-md bg-tf-accent px-3.5 py-2.5 whitespace-pre-wrap text-[var(--on-accent)] wrap-anywhere">
                  <span className="sr-only">{t("chat.you")}: </span>
                  {m.text}
                </p>
              </div>
            ) : (
              <div key={m.id} className="flex flex-col gap-2">
                <div className="flex max-w-[92%] gap-2">
                  <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-tf-accent-subtle text-tf-accent-text" aria-hidden>
                    <Sparkles className="size-4" />
                  </span>
                  <div className="min-w-0 rounded-2xl rounded-tl-md border border-tf-line bg-tf-surface px-3.5 py-2.5 text-tf-text">
                    <span className="sr-only">{t("chat.assistant")}: </span>
                    <Markdown text={m.text} onNavigate={onNavigate} />
                  </div>
                </div>
                {renderExtra?.(m)}
              </div>
            ),
          )}
          {pending && (
            <div className="flex items-center gap-2 text-sm text-tf-text-3" role="status">
              <span className="grid size-7 place-items-center rounded-full bg-tf-accent-subtle text-tf-accent-text" aria-hidden>
                <Sparkles className="size-4 animate-pulse" />
              </span>
              {t("chat.thinking")}
            </div>
          )}
        </div>

        {error && (
          <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-tf-warning-line bg-tf-warning-bg p-3 text-sm text-tf-warning-text">
            <p className="min-w-0 flex-1">{t(ERROR_TEXT[error])}</p>
            {onRetry && error !== "auth" && error !== "invalid" && (
              <button type="button" className="tf-btn tf-btn--quiet" onClick={() => { setText(""); onRetry(); }}>
                <RotateCcw aria-hidden /> {t("chat.retry")}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="border-t border-tf-line bg-tf-surface px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
        {footer ?? (
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void submit(text);
            }}
          >
            <label htmlFor="chat-input" className="sr-only">
              {placeholder ?? t("chat.placeholder")}
            </label>
            <textarea
              id="chat-input"
              ref={inputRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void submit(text);
                }
              }}
              rows={1}
              maxLength={maxLength}
              placeholder={placeholder ?? t("chat.placeholder")}
              className="max-h-32 min-h-11 flex-1 resize-none rounded-xl border border-tf-line-strong bg-tf-surface px-3 py-2.5 text-base text-tf-text outline-none field-sizing-content placeholder:text-tf-text-3 focus-visible:border-tf-accent focus-visible:ring-2 focus-visible:ring-tf-accent/30"
            />
            <button type="submit" className="tf-btn tf-btn--primary size-11 shrink-0 !p-0" disabled={pending || !text.trim()} aria-label={t("chat.send")}>
              <ArrowUp aria-hidden />
            </button>
          </form>
        )}
        {note && <p className="mt-2 text-center text-[11px] text-tf-text-3">{note}</p>}
      </div>
    </div>
  );
}
