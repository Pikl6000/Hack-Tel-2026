"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { QUESTION_MAX_LENGTH, type QuestionsResponse } from "@hacktel/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
    <Card>
      <CardHeader>
        <CardTitle>Live Q&A</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {loggedIn ? (
          <form className="space-y-2" onSubmit={async (event) => {
            event.preventDefault();
            if (pending || !text.trim()) return;
            if (await mutate(path, "POST", "Could not post your question", { text })) setText("");
          }}>
            <Label htmlFor="session-question">Your question</Label>
            <Textarea
              id="session-question"
              value={text}
              onChange={(event) => setText(event.target.value)}
              required
              maxLength={QUESTION_MAX_LENGTH}
              disabled={pending}
            />
            <Button type="submit" disabled={pending || !text.trim()}>Ask question</Button>
          </form>
        ) : (
          <p className="text-sm text-muted-foreground">
            <Link className="underline" href={`/e/${encodeURIComponent(slug)}/login?next=${encodeURIComponent(sessionPage)}`}>
              Sign in
            </Link>{" "}to ask a question or vote.
          </p>
        )}

        {loadError ? (
          <p role="status" className="text-sm text-muted-foreground">Could not refresh questions. Retrying…</p>
        ) : !questions?.length && (
          <p role="status" className="text-sm text-muted-foreground">
            {questions ? "No questions yet." : "Loading questions…"}
          </p>
        )}

        {!!questions?.length && (
          <ul className="divide-y rounded-md border">
            {questions.map((question) => {
              const questionPath = `${path}/${encodeURIComponent(question.id)}`;
              return (
                <li key={question.id} className="space-y-2 p-3">
                  <p className="whitespace-pre-wrap wrap-anywhere">{question.text}</p>
                  <p className="text-sm text-muted-foreground">{question.author}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {loggedIn ? (
                      <Button
                        type="button"
                        variant={question.voted ? "secondary" : "outline"}
                        size="sm"
                        disabled={pending || question.voted}
                        onClick={() => mutate(`${questionPath}/vote`, "POST", "Could not vote")}
                      >
                        {question.voted ? "Voted" : "Vote"} ({question.votes})
                      </Button>
                    ) : (
                      <Badge variant="outline">{question.votes} {question.votes === 1 ? "vote" : "votes"}</Badge>
                    )}
                    {question.answered ? (
                      <Badge variant="secondary">Answered</Badge>
                    ) : isOrganizer && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={pending}
                        onClick={() => mutate(`${questionPath}/answered`, "PATCH", "Could not mark question as answered", { answered: true })}
                      >
                        Mark answered
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
