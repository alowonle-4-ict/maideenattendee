"use client";

import { useState, useTransition } from "react";

import { saveProgress } from "./actions";

/** For reading lessons: the student marks them done themselves. */
export function MarkComplete({ lessonId, initiallyCompleted }: { lessonId: string; initiallyCompleted: boolean }) {
  const [completed, setCompleted] = useState(initiallyCompleted);
  const [pending, startTransition] = useTransition();

  if (completed) return <p className="text-sm text-success">✓ Lesson complete</p>;

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await saveProgress({
            lessonId,
            positionSeconds: 0,
            watchedSeconds: 0,
            durationSeconds: null,
            markComplete: true,
          });
          if (result.ok && result.completed) setCompleted(true);
        })
      }
      className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60"
    >
      {pending ? "Saving…" : "Mark as complete"}
    </button>
  );
}
