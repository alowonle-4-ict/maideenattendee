"use client";

import { useActionState, useEffect, useState } from "react";

import { replyToReview, type ReplyState } from "./actions";

const initial: ReplyState = { ok: false, message: null };

/** Post, change or remove the staff reply to one review. */
export function ReplyForm({ courseId, reviewId, response }: { courseId: string; reviewId: string; response: string | null }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(replyToReview, initial);

  useEffect(() => {
    if (state.ok && state.saved) setOpen(false);
  }, [state]);

  if (!open) {
    return (
      <div className="flex items-center gap-3 text-sm">
        <button type="button" onClick={() => setOpen(true)} className="font-semibold text-primary hover:underline">
          {response ? "Edit reply" : "Reply"}
        </button>
        {state.ok && state.message ? <span className="text-xs text-success">{state.message}</span> : null}
      </div>
    );
  }

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="reviewId" value={reviewId} />
      <textarea
        name="response"
        rows={3}
        maxLength={2000}
        defaultValue={response ?? ""}
        aria-label="Your reply"
        placeholder="Thank the student or explain what you'll change. They'll see this under their review."
        className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
      />
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground disabled:opacity-60">
          {pending ? "Saving…" : "Save reply"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="text-sm text-muted-foreground hover:text-foreground">
          Cancel
        </button>
        {response ? <span className="text-xs text-muted-foreground">Clear the text and save to remove your reply.</span> : null}
      </div>
      {state.message && !state.ok ? (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
