import { MessageSquareReply, Star } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { StarRating } from "@/components/star-rating";
import { loadCourse } from "@/lib/courses";
import { RATING_WORDS, ratingsLabel, summarizeRating, type RatingRow } from "@/lib/reviews";

import { ReplyForm } from "./reply-form";

export const metadata: Metadata = { title: "Reviews" };

type Review = {
  id: string;
  rating: number;
  body: string | null;
  response: string | null;
  responded_at: string | null;
  created_at: string;
  updated_at: string;
};

const date = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" }).format(new Date(iso));

/** Course staff read students' anonymous ratings and reviews, and reply. */
export default async function ReviewsPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams?: Promise<{ stars?: string }>;
}) {
  const { courseId } = await params;
  const { stars } = (await searchParams) ?? {};
  const { supabase, course, canManage } = await loadCourse(courseId);
  if (!canManage) notFound();

  const lms = supabase.schema("lms");
  const [{ data: ratingRows }, { data: reviewRows }] = await Promise.all([
    lms.rpc("course_rating", { p_course_id: course.id }),
    lms.rpc("course_reviews_for_staff", { p_course_id: course.id }),
  ]);
  const summary = summarizeRating((ratingRows as RatingRow[] | null)?.[0]);
  const all = (reviewRows ?? []) as Review[];
  const filter = Number(stars);
  const reviews = filter >= 1 && filter <= 5 ? all.filter((r) => r.rating === filter) : all;
  const written = all.filter((r) => r.body).length;

  return (
    <main className="container max-w-4xl space-y-6 py-10">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}/manage`} className="text-sm text-muted-foreground hover:underline">
          ← Back to manage {course.code}
        </Link>
        <h1 className="font-display text-3xl font-bold">Reviews</h1>
        <p className="text-muted-foreground">Students rate the course anonymously: you see what they wrote, never who wrote it.</p>
      </div>

      {!summary ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          No ratings yet. Enrolled students can rate the course from its main page.
        </p>
      ) : (
        <>
          <section className="grid gap-6 rounded-xl border bg-card p-5 sm:grid-cols-[auto_1fr] sm:items-center">
            <div className="space-y-1 text-center sm:pr-6">
              <p className="font-display text-5xl font-bold text-amber-500">{summary.average.toFixed(1)}</p>
              <StarRating value={summary.average} />
              <p className="text-sm text-muted-foreground">{ratingsLabel(summary.total)}</p>
            </div>
            <ul className="space-y-1.5">
              {summary.bars.map((b) => (
                <li key={b.stars}>
                  <Link
                    href={filter === b.stars ? "?" : `?stars=${b.stars}`}
                    className={`flex items-center gap-3 rounded px-1 text-sm hover:bg-muted ${filter === b.stars ? "bg-muted font-semibold" : ""}`}
                    aria-label={`${b.stars} stars: ${b.count} (${b.percent}%)${filter === b.stars ? ", showing only these; select to show all" : ""}`}
                  >
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                      <span className="block h-full bg-amber-400" style={{ width: `${b.percent}%` }} />
                    </span>
                    <span className="inline-flex w-16 items-center gap-1">
                      {b.stars} <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden />
                    </span>
                    <span className="w-10 text-right tabular-nums text-muted-foreground">{b.percent}%</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-bold">
                {filter >= 1 && filter <= 5 ? `${filter}-star reviews` : "All reviews"} ({reviews.length})
              </h2>
              <p className="text-xs text-muted-foreground">
                {written} of {all.length} came with a written comment
              </p>
            </div>
            {reviews.length === 0 ? (
              <p className="rounded-lg border p-5 text-sm text-muted-foreground">No reviews with this rating.</p>
            ) : (
              <ul className="space-y-3">
                {reviews.map((r) => (
                  <li key={r.id} className="space-y-3 rounded-xl border p-4">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <StarRating value={r.rating} />
                      <span className="text-sm font-semibold">{RATING_WORDS[r.rating]}</span>
                      <span className="text-xs text-muted-foreground">
                        {date(r.updated_at)}
                        {r.updated_at.slice(0, 16) !== r.created_at.slice(0, 16) && !r.responded_at ? " (edited)" : ""}
                      </span>
                    </div>
                    {r.body ? (
                      <p className="whitespace-pre-wrap text-sm leading-relaxed">{r.body}</p>
                    ) : (
                      <p className="text-sm italic text-muted-foreground">Rating only, no comment.</p>
                    )}
                    {r.response ? (
                      <div className="space-y-1 rounded-lg bg-muted/60 p-3">
                        <p className="flex items-center gap-1.5 text-xs font-bold">
                          <MessageSquareReply className="h-3.5 w-3.5" aria-hidden /> Your reply{r.responded_at ? ` · ${date(r.responded_at)}` : ""}
                        </p>
                        <p className="whitespace-pre-wrap text-sm">{r.response}</p>
                      </div>
                    ) : null}
                    <ReplyForm courseId={course.id} reviewId={r.id} response={r.response} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}
