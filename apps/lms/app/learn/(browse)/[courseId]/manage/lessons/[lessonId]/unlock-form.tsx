"use client";

import { useActionState } from "react";

import { saveUnlockRules, type UnlockState } from "./unlock-actions";

const initial: UnlockState = { ok: false, message: null };

export type QuizOption = { id: string; title: string; is_published: boolean; pass_mark: number | null };

/** Lecturer settings for when students can open a lesson. */
export function UnlockForm({
  courseId,
  lessonId,
  afterPrevious,
  quizId,
  quizzes,
  isFirst,
}: {
  courseId: string;
  lessonId: string;
  afterPrevious: boolean;
  quizId: string | null;
  quizzes: QuizOption[];
  isFirst: boolean;
}) {
  const [state, action, pending] = useActionState(saveUnlockRules, initial);

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="lessonId" value={lessonId} />
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="afterPrevious" defaultChecked={afterPrevious} className="mt-0.5 h-4 w-4" />
        <span>
          <span className="block font-medium">Students must finish the previous lesson first</span>
          <span className="block text-muted-foreground">
            {isFirst ? "This is the first lesson, so this has no effect unless you add lessons before it." : "Videos count as finished once most of the video has been watched; readings once the student marks them complete."}
          </span>
        </span>
      </label>
      <label className="block space-y-1.5 text-sm">
        <span className="block font-medium">Students must pass a quiz first</span>
        <select name="quizId" defaultValue={quizId ?? ""} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm">
          <option value="">No quiz needed</option>
          {quizzes.map((q) => (
            <option key={q.id} value={q.id}>
              {q.title}
              {q.pass_mark !== null ? ` (pass mark ${q.pass_mark}%)` : " (any submission)"}
              {q.is_published ? "" : " (draft, doesn't lock until published)"}
            </option>
          ))}
        </select>
        <span className="block text-muted-foreground">
          {quizzes.length ? "Students unlock the lesson by reaching the quiz's pass mark, or by submitting it if it has no pass mark." : "This course has no quizzes yet."}
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60">
          {pending ? "Saving…" : "Save unlock rules"}
        </button>
        {state.message ? (
          <p role={state.ok ? "status" : "alert"} className={`text-sm ${state.ok ? "text-success" : "text-destructive"}`}>
            {state.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
