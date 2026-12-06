"use client";

import { MessageSquarePlus, Send } from "lucide-react";
import { useActionState, useState } from "react";

import { replyToThread, startThread, type ForumState } from "./actions";

const initial: ForumState = { ok: false, message: null };
const field =
  "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15";

export function NewThreadForm({ courseId }: { courseId: string }) {
  const [state, action, pending] = useActionState(startThread, initial);
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:opacity-90"
      >
        <MessageSquarePlus className="h-4 w-4" aria-hidden /> Start a discussion
      </button>
    );
  }

  return (
    <form action={action} className="space-y-3 rounded-xl border bg-card p-4">
      <input type="hidden" name="courseId" value={courseId} />
      <label className="block space-y-1.5 text-sm font-medium">
        <span>Title</span>
        <input name="title" required minLength={3} maxLength={200} autoFocus placeholder="e.g. Study group for the mid-semester test" className={field} />
      </label>
      <label className="block space-y-1.5 text-sm font-medium">
        <span>
          Message <span className="font-normal text-muted-foreground">(optional)</span>
        </span>
        <textarea name="body" rows={5} maxLength={10000} className={field} />
      </label>
      <p className="text-xs text-muted-foreground">Everyone in the course, including your lecturer, can read and reply. Your name is shown.</p>
      {state.message && !state.ok ? (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      ) : null}
      <div className="flex items-center gap-2">
        <button type="submit" disabled={pending} className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-60">
          {pending ? "Posting…" : "Post"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2 text-sm hover:bg-muted">
          Cancel
        </button>
      </div>
    </form>
  );
}

export function ThreadReplyForm({ courseId, threadId }: { courseId: string; threadId: string }) {
  const [state, action, pending] = useActionState(replyToThread, initial);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="threadId" value={threadId} />
      <label className="block space-y-1.5 text-sm font-medium">
        <span>Your reply</span>
        {/* A new key after each reply clears the box. */}
        <textarea key={state.saved ?? 0} name="body" required rows={4} maxLength={5000} className={field} />
      </label>
      {state.message && !state.ok ? (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-60"
      >
        <Send className="h-4 w-4" aria-hidden /> {pending ? "Posting…" : "Reply"}
      </button>
    </form>
  );
}
