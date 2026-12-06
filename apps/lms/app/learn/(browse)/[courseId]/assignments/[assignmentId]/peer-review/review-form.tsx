"use client";

import { useActionState } from "react";

import { SCALE, SCALE_LABEL } from "@/lib/peer-review";

import { savePeerReview, type ReviewState } from "./actions";

const initial: ReviewState = { ok: false, message: null };

export function PeerReviewForm({
  courseId,
  assignmentId,
  reviewId,
  criteria,
  scores,
  comment,
  readOnly,
}: {
  courseId: string;
  assignmentId: string;
  reviewId: string;
  criteria: string[];
  scores: number[] | null;
  comment: string;
  readOnly: boolean;
}) {
  const [state, action, pending] = useActionState(savePeerReview, initial);
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="assignmentId" value={assignmentId} />
      <input type="hidden" name="reviewId" value={reviewId} />
      <input type="hidden" name="criteriaCount" value={criteria.length} />
      {criteria.map((c, i) => (
        <fieldset key={i} className="space-y-2" disabled={readOnly}>
          <legend className="text-sm font-medium">{c}</legend>
          <div className="flex flex-wrap gap-2">
            {SCALE.map((n) => (
              <label key={n} className="flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10">
                <input type="radio" name={`score-${i}`} value={n} required defaultChecked={scores?.[i] === n} className="h-3.5 w-3.5" />
                <span>
                  {n} <span className="text-muted-foreground">{SCALE_LABEL[n]}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <label className="block space-y-1.5 text-sm font-medium">
        <span>Comment for your classmate</span>
        <textarea
          name="comment"
          required
          rows={6}
          maxLength={5000}
          readOnly={readOnly}
          defaultValue={comment}
          placeholder="What works well, and one or two things that would make it better."
          className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
        />
      </label>
      {readOnly ? null : (
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={pending} className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-60">
            {pending ? "Saving…" : scores ? "Update review" : "Submit review"}
          </button>
          <span className="text-xs text-muted-foreground">Your classmate sees your scores and comment, not your name.</span>
        </div>
      )}
      {state.message ? (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
