"use client";

import { Send } from "lucide-react";
import { useActionState, useEffect, useRef } from "react";

import { replyToConversation, type ReplyState } from "@/app/learn/message-actions";

const initial: ReplyState = { ok: false, message: null };

export function ConversationReplyForm({
  courseId,
  messageId,
  studentId,
  hint,
}: {
  courseId: string;
  messageId: string;
  studentId: string;
  hint: string;
}) {
  const [state, action, pending] = useActionState(replyToConversation, initial);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok && state.saved) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={action} className="space-y-2">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="messageId" value={messageId} />
      <input type="hidden" name="studentId" value={studentId} />
      <label className="block space-y-1.5 text-sm font-medium">
        <span>Reply</span>
        <textarea
          name="body"
          required
          rows={4}
          maxLength={5000}
          className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-60"
        >
          <Send className="h-4 w-4" aria-hidden /> {pending ? "Sending…" : "Send reply"}
        </button>
        <span className="text-xs text-muted-foreground">{hint}</span>
      </div>
      {state.message ? (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
