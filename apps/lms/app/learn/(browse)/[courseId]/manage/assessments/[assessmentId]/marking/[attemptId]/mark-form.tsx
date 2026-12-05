"use client";

import { useActionState } from "react";

import { saveMarks, type MarkState } from "../actions";

const initial: MarkState = { ok: false, message: null };

/**
 * Wraps the per-question mark boxes (rendered by the server page as
 * children) in one form, with save buttons and the result message.
 */
export function MarkForm({
  courseId,
  assessmentId,
  attemptId,
  children,
}: {
  courseId: string;
  assessmentId: string;
  attemptId: string;
  children: React.ReactNode;
}) {
  const [state, action, pending] = useActionState(saveMarks, initial);
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="assessmentId" value={assessmentId} />
      <input type="hidden" name="attemptId" value={attemptId} />
      {children}
      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur">
        <button
          type="submit"
          name="next"
          value="next"
          disabled={pending}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60"
        >
          {pending ? "Saving…" : "Save and mark next"}
        </button>
        <button
          type="submit"
          name="next"
          value="stay"
          disabled={pending}
          className="rounded-lg border px-4 py-2 text-sm font-medium hover:bg-muted disabled:opacity-60"
        >
          Save
        </button>
        {state.message ? (
          <p role="status" className={`text-sm ${state.ok ? "text-success" : "text-destructive"}`}>
            {state.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
