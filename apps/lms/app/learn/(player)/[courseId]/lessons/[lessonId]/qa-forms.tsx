"use client";

import { MessageSquarePlus, Send } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";

import { askQuestion, replyToQuestion, type QaState } from "./qa-actions";

const initial: QaState = { ok: false, message: null };
const field = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15";

export function AskQuestionForm({ courseId, lessonId }: { courseId: string; lessonId: string }) {
  const [state, action, pending] = useActionState(askQuestion, initial);
  const [open, setOpen] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) {
      form.current?.reset();
      setOpen(false);
    }
  }, [state]);

  if (!open) {
    return (
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:opacity-90"
        >
          <MessageSquarePlus className="h-4 w-4" aria-hidden /> Ask a question
        </button>
        {state.ok && state.message ? <p className="text-sm text-success">{state.message}</p> : null}
      </div>
    );
  }

  return (
    <form ref={form} action={action} className="space-y-3 rounded-xl border bg-card p-4">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="lessonId" value={lessonId} />
      <label className="block space-y-1.5 text-sm font-medium">
        <span>Title or summary</span>
        <input name="title" required minLength={3} maxLength={200} autoFocus placeholder="e.g. Why does pop() return the last item?" className={field} />
      </label>
      <label className="block space-y-1.5 text-sm font-medium">
        <span>
          Details <span className="font-normal text-muted-foreground">(optional)</span>
        </span>
        <textarea name="body" rows={4} maxLength={5000} placeholder="What have you tried? Include the part of the lesson you're asking about." className={field} />
      </label>
      {state.message && !state.ok ? <p role="alert" className="text-sm text-destructive">{state.message}</p> : null}
      <div className="flex items-center gap-2">
        <button type="submit" disabled={pending} className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-60">
          {pending ? "Posting…" : "Post question"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2 text-sm hover:bg-muted">
          Cancel
        </button>
      </div>
    </form>
  );
}

export function ReplyForm({ courseId, lessonId, questionId }: { courseId: string; lessonId: string; questionId: string }) {
  const [state, action, pending] = useActionState(replyToQuestion, initial);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) form.current?.reset();
  }, [state]);

  return (
    <form ref={form} action={action} className="space-y-2">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="lessonId" value={lessonId} />
      <input type="hidden" name="questionId" value={questionId} />
      <div className="flex items-end gap-2">
        <label className="flex-1">
          <span className="sr-only">Write a reply</span>
          <textarea name="body" rows={2} required maxLength={5000} placeholder="Write a reply…" className={field} />
        </label>
        <button
          type="submit"
          disabled={pending}
          aria-label="Post reply"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground disabled:opacity-60"
        >
          <Send className="h-4 w-4" aria-hidden />
        </button>
      </div>
      {state.message && !state.ok ? <p role="alert" className="text-sm text-destructive">{state.message}</p> : null}
    </form>
  );
}
