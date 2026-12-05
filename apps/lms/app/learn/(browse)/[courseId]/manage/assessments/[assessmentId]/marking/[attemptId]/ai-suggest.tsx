"use client";

import { Sparkles } from "lucide-react";
import { useState, useTransition } from "react";

import { suggestAiMark } from "../actions";

/**
 * "Suggest mark with AI" for one essay. Fills that question's marks and
 * feedback boxes with Claude's suggestion; the lecturer reviews, edits and
 * saves as usual. Nothing is saved by this button.
 */
export function AiSuggest({
  courseId,
  attemptId,
  questionId,
}: {
  courseId: string;
  attemptId: string;
  questionId: string;
}) {
  const [pending, startTransition] = useTransition();
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const suggest = () => {
    setNote(null);
    startTransition(async () => {
      const result = await suggestAiMark(courseId, attemptId, questionId);
      if (!result.ok) {
        setNote({ ok: false, text: result.message });
        return;
      }
      const score = document.querySelector<HTMLInputElement>(`input[name="score:${questionId}"]`);
      const feedback = document.querySelector<HTMLTextAreaElement>(`textarea[name="feedback:${questionId}"]`);
      if (score) score.value = String(result.suggestion.score);
      if (feedback) feedback.value = result.suggestion.feedback;
      setNote({
        ok: true,
        text: `AI suggested ${result.suggestion.score}. ${result.suggestion.rationale} Review and edit before saving.`,
      });
    });
  };

  return (
    <div className="space-y-1.5">
      <button
        type="button"
        onClick={suggest}
        disabled={pending}
        className="inline-flex items-center gap-1.5 rounded-md border border-primary/30 bg-primary/5 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/10 disabled:opacity-60"
      >
        <Sparkles className="h-3.5 w-3.5" aria-hidden />
        {pending ? "Asking the AI…" : "Suggest mark with AI"}
      </button>
      {note ? (
        <p role="status" className={`text-xs ${note.ok ? "text-muted-foreground" : "text-destructive"}`}>
          {note.text}
        </p>
      ) : null}
    </div>
  );
}
