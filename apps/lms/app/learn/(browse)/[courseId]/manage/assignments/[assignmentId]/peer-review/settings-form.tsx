"use client";

import { useActionState } from "react";

import { savePeerSettings, type SettingsState } from "./actions";

const initial: SettingsState = { ok: false, message: null };
const field = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm";

export function PeerSettingsForm({
  courseId,
  assignmentId,
  values,
  locked,
}: {
  courseId: string;
  assignmentId: string;
  values: { criteria: string; perStudent: number; dueAt: string } | null;
  locked: boolean;
}) {
  const [state, action, pending] = useActionState(savePeerSettings, initial);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="assignmentId" value={assignmentId} />
      <label className="block space-y-1.5 text-sm font-medium">
        <span>Criteria, one per line (up to 10)</span>
        <textarea
          name="criteria"
          rows={5}
          required
          readOnly={locked}
          defaultValue={values?.criteria ?? "Clear and well organised\nAnswers the question fully\nUses evidence or examples"}
          className={`${field} ${locked ? "bg-muted/50" : ""}`}
        />
        <span className="block text-xs font-normal text-muted-foreground">
          {locked ? "Reviews have started, so the criteria can no longer change." : "Classmates score each from 1 (poor) to 5 (excellent) and leave a comment."}
        </span>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block space-y-1.5 text-sm font-medium">
          <span>Reviews per student</span>
          <select name="perStudent" defaultValue={String(values?.perStudent ?? 2)} className={field}>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1.5 text-sm font-medium">
          <span>Review deadline (optional, Lagos time)</span>
          <input type="datetime-local" name="dueAt" defaultValue={values?.dueAt ?? ""} className={field} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-60">
          {pending ? "Saving…" : values ? "Save settings" : "Turn on peer review"}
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
