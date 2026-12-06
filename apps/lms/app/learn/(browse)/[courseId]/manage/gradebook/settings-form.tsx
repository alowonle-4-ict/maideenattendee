"use client";

import { useActionState, useState } from "react";

import { saveGradeSettings, type FormState } from "./actions";

const initial: FormState = { ok: false, message: null };

export function GradeSettingsForm({ courseId, quizWeight, gradesVisible }: { courseId: string; quizWeight: number; gradesVisible: boolean }) {
  const [state, action, pending] = useActionState(saveGradeSettings, initial);
  const [quiz, setQuiz] = useState(quizWeight);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="courseId" value={courseId} />
      <div className="space-y-2">
        <label htmlFor="quizWeight" className="text-sm font-medium">
          Weighting: quizzes <strong>{quiz}%</strong>, assignments <strong>{100 - quiz}%</strong>
        </label>
        <input
          id="quizWeight"
          type="range"
          name="quizWeight"
          min={0}
          max={100}
          step={5}
          value={quiz}
          onChange={(e) => setQuiz(Number(e.target.value))}
          className="w-full accent-primary"
        />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="gradesVisible" defaultChecked={gradesVisible} className="h-4 w-4" />
        <span>Students can see their gradebook (each quiz score and assignment mark is always shown on its own page)</span>
      </label>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60">
          {pending ? "Saving…" : "Save"}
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
