"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowUp, Check, MessageCircle } from "lucide-react";
import { QUESTION_MAX_LENGTH, type QuestionsResponse } from "@hacktel/shared";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export function SessionQuestions({
  sessionId,
  slug,
  loggedIn,
  isOrganizer,
}: {
  sessionId: string;
  slug: string;
  loggedIn: boolean;
  isOrganizer: boolean;
}) {
  const path = `/api/sessions/${encodeURIComponent(sessionId)}/questions`;
  const sessionPage = `/e/${encodeURIComponent(slug)}/sessions/${encodeURIComponent(sessionId)}`;
  const [questions, setQuestions] = useState<QuestionsResponse["questions"] | null>(null);
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [posted, setPosted] = useState(false);

  useEffect(() => {
    if (pending) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    async function poll() {
      if (document.visibilityState === "visible") {
        try {
          const res = await fetch(path, { cache: "no-store", signal: controller.signal });
          if (!res.ok) throw new Error("Could not load questions");
          const { questions }: QuestionsResponse = await res.json();
          if (!controller.signal.aborted) {
            setQuestions(questions);
            setLoadError(false);
          }
        } catch {
          if (!controller.signal.aborted) setLoadError(true);
        }
      }
      if (!controller.signal.aborted) timer = setTimeout(poll, 5000);
    }

    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [path, pending]);

  async function mutate(url: string, method: "POST" | "PATCH", errorMessage: string, body?: object) {
    setPending(true);
    try {
      const res = await fetch(url, body ? {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      } : { method });
      if (res.ok) return true;
    } catch {
      // Network errors and unsuccessful responses share the same action message.
    } finally {
      setPending(false);
    }
    toast.error(errorMessage);
    return false;
  }

  return (
    <section className="tf-card space-y-4" aria-labelledby="session-questions-heading">
      <div className="flex items-center gap-2"><MessageCircle className="size-5" aria-hidden /><h2 id="session-questions-heading" className="text-[22px] font-extrabold min-[900px]:text-2xl">Live Q&amp;A</h2><span className="tf-live ml-auto">LIVE</span></div>
      <p className="text-sm text-tf-text-3">Ask the speakers a question or vote for one you’d like answered.</p>
      <div className="space-y-4">
        {loggedIn ? (
          <form className="space-y-2" onSubmit={async (event) => {
            event.preventDefault();
            if (pending || !text.trim()) return;
            if (await mutate(path, "POST", "Could not post your question", { text })) {
              setText("");
              setPosted(true);
            }
          }}>
            <Label htmlFor="session-question">Your question</Label>
            <Textarea
              id="session-question"
              value={text}
              onChange={(event) => { setText(event.target.value); setPosted(false); }}
              placeholder="What would you like to ask?"
              required
              maxLength={QUESTION_MAX_LENGTH}
              disabled={pending}
            />
            <div className="flex flex-wrap items-center justify-between gap-2"><span className="tf-num text-xs text-tf-text-3">{text.length}/{QUESTION_MAX_LENGTH}</span><button type="submit" className="tf-btn tf-btn--secondary" disabled={pending || !text.trim()}>Ask question</button></div>
            {posted && <p role="status" className="flex items-center gap-2 rounded-xl border border-tf-success-line bg-tf-success-bg p-3 text-sm text-tf-success-text"><Check className="size-4" aria-hidden />Question sent</p>}
          </form>
        ) : (
          <p className="text-sm text-tf-text-3">
            <Link className="tf-link" href={`/e/${encodeURIComponent(slug)}/login?next=${encodeURIComponent(sessionPage)}`}>
              Sign in
            </Link>{" "}to ask a question or vote.
          </p>
        )}

        {loadError ? (
          <p role="status" className="rounded-xl border border-tf-warning-line bg-tf-warning-bg p-3 text-sm text-tf-warning-text">Could not refresh questions. Retrying…</p>
        ) : !questions?.length && (
          <p role="status" className="text-sm text-tf-text-3">
            {questions ? "No questions yet. Be the first to ask." : "Loading questions…"}
          </p>
        )}

        {!!questions?.length && (
          <ul className="divide-y divide-tf-line overflow-hidden rounded-xl border border-tf-line">
            {questions.map((question) => {
              const questionPath = `${path}/${encodeURIComponent(question.id)}`;
              return (
                <li key={question.id} className="space-y-2 p-3">
                  <p className="whitespace-pre-wrap wrap-anywhere">{question.text}</p>
                  <p className="text-sm text-tf-text-3">{question.author}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {loggedIn ? (
                      <button
                        type="button"
                        className={`tf-btn ${question.voted ? "tf-btn--added" : "tf-btn--quiet"}`}
                        aria-pressed={question.voted}
                        disabled={pending || question.voted}
                        onClick={() => mutate(`${questionPath}/vote`, "POST", "Could not vote")}
                      >
                        <ArrowUp aria-hidden />{question.voted ? "Voted" : "Vote"} ({question.votes})
                      </button>
                    ) : (
                      <span className="tf-badge tf-badge--outline tf-num">{question.votes} {question.votes === 1 ? "vote" : "votes"}</span>
                    )}
                    {question.answered ? (
                      <span className="tf-badge tf-badge--checked"><Check className="size-3.5" aria-hidden />Answered</span>
                    ) : isOrganizer && (
                      <button
                        type="button"
                        className="tf-btn tf-btn--quiet"
                        disabled={pending}
                        onClick={() => mutate(`${questionPath}/answered`, "PATCH", "Could not mark question as answered", { answered: true })}
                      >
                        Mark answered
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
