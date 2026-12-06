"use client";

import { MessageSquareReply, Star } from "lucide-react";
import { useActionState, useEffect, useState } from "react";

import { RATING_WORDS } from "@/lib/reviews";

import { deleteReview, saveReview, type ReviewState } from "./review-actions";

export type MyReview = { id: string; rating: number; body: string | null; response: string | null; responded_at: string | null };

const initial: ReviewState = { ok: false, message: null };

/** The student's own rating and review of the course, anonymous to staff. */
export function ReviewCard({ courseId, review }: { courseId: string; review: MyReview | null }) {
  const [editing, setEditing] = useState(!review);
  const [rating, setRating] = useState(review?.rating ?? 0);
  const [hover, setHover] = useState(0);
  const [state, action, pending] = useActionState(saveReview, initial);

  useEffect(() => {
    if (state.ok && state.saved) setEditing(false);
  }, [state]);
  useEffect(() => {
    setRating(review?.rating ?? 0);
    if (!review) setEditing(true);
  }, [review]);

  const shown = hover || rating;

  return (
    <section className="space-y-3 rounded-xl border p-5" aria-labelledby="my-review">
      <div className="space-y-1">
        <h2 id="my-review" className="font-display text-xl font-bold">
          {review ? "Your review" : "Rate this course"}
        </h2>
        <p className="text-sm text-muted-foreground">Your lecturer sees your stars and comments, but not your name.</p>
      </div>

      {review && !editing ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex" aria-label={`${review.rating} out of 5 stars`}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Star key={n} className={`h-5 w-5 text-amber-400 ${n <= review.rating ? "fill-amber-400" : ""}`} aria-hidden />
              ))}
            </span>
            <span className="text-sm font-semibold">{RATING_WORDS[review.rating]}</span>
          </div>
          {review.body ? <p className="whitespace-pre-wrap text-sm leading-relaxed">{review.body}</p> : null}
          {review.response ? (
            <div className="space-y-1 rounded-lg bg-muted/60 p-3">
              <p className="flex items-center gap-1.5 text-xs font-bold">
                <MessageSquareReply className="h-3.5 w-3.5" aria-hidden /> Reply from your lecturer
              </p>
              <p className="whitespace-pre-wrap text-sm">{review.response}</p>
            </div>
          ) : null}
          <div className="flex items-center gap-3 text-sm">
            <button type="button" onClick={() => setEditing(true)} className="font-semibold text-primary hover:underline">
              Edit
            </button>
            <form
              action={deleteReview}
              onSubmit={(e) => {
                if (!window.confirm("Delete your review? Your rating will be removed too.")) e.preventDefault();
              }}
            >
              <input type="hidden" name="courseId" value={courseId} />
              <input type="hidden" name="reviewId" value={review.id} />
              <button type="submit" className="text-muted-foreground hover:text-destructive">
                Delete
              </button>
            </form>
          </div>
        </div>
      ) : (
        <form action={action} className="space-y-3">
          <input type="hidden" name="courseId" value={courseId} />
          <input type="hidden" name="reviewId" value={review?.id ?? ""} />
          <fieldset className="space-y-1">
            <legend className="sr-only">Your rating</legend>
            <div className="flex items-center gap-2" onMouseLeave={() => setHover(0)}>
              <span className="inline-flex">
                {[1, 2, 3, 4, 5].map((n) => (
                  <label key={n} className="cursor-pointer p-0.5" onMouseEnter={() => setHover(n)}>
                    <input
                      type="radio"
                      name="rating"
                      value={n}
                      checked={rating === n}
                      onChange={() => setRating(n)}
                      className="peer sr-only"
                      aria-label={`${n} star${n === 1 ? "" : "s"}: ${RATING_WORDS[n]}`}
                    />
                    <Star
                      className={`h-7 w-7 text-amber-400 transition peer-focus-visible:rounded peer-focus-visible:ring-2 peer-focus-visible:ring-ring ${n <= shown ? "fill-amber-400" : ""}`}
                      aria-hidden
                    />
                  </label>
                ))}
              </span>
              <span className="text-sm font-semibold">{shown ? RATING_WORDS[shown] : "Choose a rating"}</span>
            </div>
          </fieldset>
          <label className="block space-y-1.5 text-sm font-medium">
            <span>What did you think? (optional)</span>
            <textarea
              name="body"
              rows={3}
              maxLength={2000}
              defaultValue={review?.body ?? ""}
              placeholder="What worked well, and what could be better?"
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
            />
          </label>
          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={pending || !rating}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60"
            >
              {pending ? "Saving…" : review ? "Save changes" : "Submit review"}
            </button>
            {review ? (
              <button type="button" onClick={() => setEditing(false)} className="text-sm text-muted-foreground hover:text-foreground">
                Cancel
              </button>
            ) : null}
          </div>
          {state.message ? (
            <p role="alert" className="text-sm text-destructive">
              {state.message}
            </p>
          ) : null}
        </form>
      )}
    </section>
  );
}
