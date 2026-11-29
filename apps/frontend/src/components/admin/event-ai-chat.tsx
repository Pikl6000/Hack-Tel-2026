"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Loader2, MessageCirclePlus, RotateCcw, Sparkles, X } from "lucide-react";
import {
  EVENT_CHAT_MAX_MESSAGE,
  type DraftChange,
  type DraftIssue,
  type EventChatApplyResponse,
  type EventChatCommitResponse,
  type EventChatResponse,
  type EventDraft,
} from "@hacktel/shared";
import { ChatPanel } from "@/components/chat/chat-panel";
import { useChat } from "@/components/chat/use-chat";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { DraftPreview } from "./event-draft-preview";

/**
 * Create or edit an event by chatting with the AI (#97, docs/EVENT_CHAT.md).
 * Chat on the left, live preview of the draft on the right (tabs on a phone).
 * Nothing is saved until the user presses "Create draft event" / "Apply changes".
 *
 * create: POST /api/admin/ai/event-chat (+ /:sessionId/commit), platform admin only
 * edit:   POST /api/events/:slug/ai/event-chat (+ /:sessionId/apply), admin or the event's organizer
 */

type Mode = "create" | "edit";
type Response = EventChatResponse & { changes?: DraftChange[] };
/** What each answer leaves behind; the newest one is the current draft (kept in sessionStorage with the chat). */
type Snapshot = { sessionId: string; draft: EventDraft; issues: DraftIssue[]; ready: boolean; changes: DraftChange[] };

const CREATE_SUGGESTIONS = [
  "One-day AI conference in Bratislava on 20 May 2027 for 150 people, 2 rooms",
  "Half-day cloud meetup in Vienna next spring, 60 people, one room, lunch at 12",
  "I will paste our agenda from an email",
];
const EDIT_SUGGESTIONS = ["Move the lunch 30 minutes later", "Add a 15 min coffee break in the afternoon", "Add a workshop room for 40 people"];

export type EventAiChatProps = {
  mode: Mode;
  /** The saved event (edit mode). */
  slug?: string;
  /** Who is chatting, so conversations of different people never mix in one browser. */
  userKey: string;
  /** The classic form, offered when AI is not available. */
  formHref: string;
  /** Where to go after "Apply changes" / "Discard" (edit mode). */
  doneHref?: string;
  /** The page has a phone bottom bar (organizer area), so leave room for it. */
  withBottomNav?: boolean;
};

export function EventAiChat({ mode, slug, userKey, formHref, doneHref, withBottomNav }: EventAiChatProps) {
  const router = useRouter();
  const [tab, setTab] = useState<"chat" | "preview">("chat");
  const [expired, setExpired] = useState(false);
  const [slugError, setSlugError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const lastSession = useRef<string | undefined>(undefined);

  const base = mode === "create" ? "/api/admin/ai/event-chat" : `/api/events/${encodeURIComponent(slug ?? "")}/ai/event-chat`;
  const chat = useChat<Response, Snapshot>({
    endpoint: base,
    storageKey: mode === "create" ? `ba_event_chat:new:${userKey}` : `ba_event_chat:edit:${slug}:${userKey}`,
    toExtra: (r) => ({ sessionId: r.sessionId, draft: r.draft, issues: r.issues, ready: r.ready, changes: r.changes ?? [] }),
    onResponse: (r) => {
      // A different session id means the backend forgot the conversation and started a new draft.
      if (lastSession.current && lastSession.current !== r.sessionId) setExpired(true);
      setSlugError(null);
      setSaveError(null);
    },
  });

  const snapshot = [...chat.messages].reverse().find((m) => m.role === "assistant" && m.extra)?.extra ?? null;
  lastSession.current = snapshot?.sessionId;
  const issues = snapshot?.issues ?? [];
  const changes = snapshot?.changes ?? [];
  const blocking = issues.filter((i) => i.severity !== "warning");
  const errors = issues.filter((i) => i.severity === "error");
  const missing = issues.filter((i) => i.severity === "missing");
  const canSave = !!snapshot?.ready && (mode === "create" || changes.length > 0) && !expired;

  const why = !snapshot
    ? mode === "create"
      ? "Describe the event in the chat first"
      : "Ask for a change in the chat first"
    : expired
      ? "The conversation expired, start again"
      : errors.length
        ? `Fix ${errors.length} ${errors.length === 1 ? "error" : "errors"} first`
        : missing.length
          ? `Still needed: ${missing
              .slice(0, 2)
              .map((i) => i.message)
              .join(", ")}${missing.length > 2 ? ` and ${missing.length - 2} more` : ""}`
          : mode === "edit" && !changes.length
            ? "No changes yet"
            : null;

  function startOver() {
    chat.reset();
    setExpired(false);
    setSlugError(null);
    setSaveError(null);
  }

  async function save() {
    if (!snapshot || !canSave) return;
    setSaving(true);
    setSaveError(null);
    try {
      const sid = encodeURIComponent(snapshot.sessionId);
      const res = await fetch(mode === "create" ? `${base}/${sid}/commit` : `${base}/${sid}/apply`, { method: "POST" });
      const body = (await res.json().catch(() => ({}))) as Partial<EventChatCommitResponse & EventChatApplyResponse> & { error?: string };
      if (!res.ok) {
        if (res.status === 404) setExpired(true);
        else if (res.status === 409 && mode === "create") {
          setSlugError(`${body.error ?? "This address is already taken"}. Ask the AI for another address.`);
          setTab("preview");
        } else setSaveError(body.error ?? "Could not save. Try again.");
        return;
      }
      chat.reset();
      if (mode === "create") {
        toast.success("Draft event created. Attendees do not see it until you publish it.");
        router.push(`/admin/events/${body.slug}/program`);
      } else {
        toast.success(`Applied ${changes.length} ${changes.length === 1 ? "change" : "changes"}`);
        router.push(doneHref ?? "/admin");
      }
      router.refresh();
    } catch {
      setSaveError("Could not reach the server. Try again.");
    } finally {
      setSaving(false);
    }
  }

  function discard() {
    startOver();
    if (doneHref) router.push(doneHref);
  }

  const confirmBar = (
    <div className="space-y-2">
      {saveError && (
        <p className="tf-conflict" role="alert">
          {saveError}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {mode === "edit" && (
          <button type="button" className="tf-btn tf-btn--ghost" onClick={discard} disabled={saving}>
            <X aria-hidden /> Discard
          </button>
        )}
        <button type="button" className="tf-btn tf-btn--primary flex-1" onClick={save} disabled={!canSave || saving || chat.pending}>
          {saving ? <Loader2 className="animate-spin" aria-hidden /> : <Check aria-hidden />}
          {mode === "create" ? "Create draft event" : "Apply changes"}
        </button>
      </div>
      {why && <p className="text-center text-[13px] text-tf-text-2">{why}</p>}
    </div>
  );

  const chatPane = (
    <div className={cn("flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-tf-line bg-tf-bg", tab !== "chat" && "max-[899px]:hidden")}>
      <div className="flex items-center gap-2 border-b border-tf-line bg-tf-surface px-4 py-2.5">
        <Sparkles className="size-4 text-tf-accent-text" aria-hidden />
        <h2 className="flex-1 text-[15px] font-extrabold">{mode === "create" ? "Create with AI" : "Edit with AI"}</h2>
        {chat.messages.length > 0 && (
          <button type="button" className="tf-btn tf-btn--quiet h-9 px-3 text-sm" onClick={startOver} disabled={saving}>
            <MessageCirclePlus aria-hidden /> Start over
          </button>
        )}
      </div>
      {expired && (
        <div className="tf-conflict m-3 flex-wrap items-center" role="alert">
          <span className="min-w-0 flex-1">The conversation expired, start again.</span>
          <button type="button" className="tf-btn tf-btn--quiet h-9" onClick={startOver} disabled={saving}>
            <RotateCcw aria-hidden /> Start again
          </button>
        </div>
      )}
      <ChatPanel
        messages={chat.messages}
        // While saving, the draft must not change: no new messages, retries or a new conversation.
        pending={chat.pending || saving}
        error={chat.error}
        failed={chat.failed}
        onSend={(text) => (saving ? false : chat.send(text))}
        onRetry={() => {
          if (!saving) void chat.retry();
        }}
        maxLength={EVENT_CHAT_MAX_MESSAGE}
        placeholder={mode === "create" ? "Describe the event or paste an agenda…" : "What should change?"}
        intro={
          <div className="space-y-1">
            <p className="text-[17px] font-bold text-tf-text">{mode === "create" ? "Let’s build your event" : "What would you like to change?"}</p>
            <p className="text-sm text-tf-text-2">
              {mode === "create"
                ? "Describe the idea or paste an agenda. I fill in the preview and ask for what is still missing. Nothing is saved until you confirm, and the event starts as a hidden draft."
                : "Ask for changes in plain words. The preview marks what is new, changed or removed. Nothing is saved until you press Apply changes."}
            </p>
          </div>
        }
        suggestions={mode === "create" ? CREATE_SUGGESTIONS : EDIT_SUGGESTIONS}
        note={
          chat.error === "unavailable" ? (
            <>
              AI is not available right now.{" "}
              <Link href={formHref} className="tf-link">
                {mode === "create" ? "Use the form instead" : "Edit with the form instead"}
              </Link>
            </>
          ) : (
            "AI can make mistakes. Check the preview before you save."
          )
        }
      />
    </div>
  );

  return (
    <div
      className={cn(
        "flex min-h-[520px] flex-col gap-3",
        // Phone: the tool fills the screen below the top bar (the page title scrolls away); desktop: below the title.
        withBottomNav
          ? "h-[calc(100dvh-var(--topbar-height)-var(--bottomnav-height)-24px)] min-[900px]:h-[calc(100dvh-var(--topbar-height)-150px)]"
          : "h-[calc(100dvh-var(--topbar-height)-24px)] min-[900px]:h-[calc(100dvh-var(--topbar-height)-150px)]",
      )}
    >
      <Tabs value={tab} onValueChange={(v) => setTab(v as "chat" | "preview")} className="min-[900px]:hidden">
        <TabsList className="w-full">
          <TabsTrigger value="chat">Chat</TabsTrigger>
          <TabsTrigger value="preview">
            Preview
            {blocking.length > 0 && (
              <span className="tf-badge tf-badge--pill bg-tf-accent-subtle text-tf-accent-text" aria-label={`${blocking.length} open issues`}>
                {blocking.length}
              </span>
            )}
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="flex min-h-0 flex-1 gap-4">
        {chatPane}
        <div
          className={cn(
            "flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-tf-line bg-tf-bg min-[900px]:flex-[1.2]",
            tab !== "preview" && "max-[899px]:hidden",
          )}
        >
          <DraftPreview
            mode={mode}
            draft={snapshot?.draft ?? null}
            issues={issues}
            changes={changes}
            slugError={slugError}
            footer={confirmBar}
            footerClassName="max-[899px]:hidden"
          />
        </div>
      </div>

      {/* Phone: the confirm button stays visible on both tabs. */}
      <div className="rounded-xl border border-tf-line bg-tf-surface p-3 min-[900px]:hidden">{confirmBar}</div>
    </div>
  );
}
