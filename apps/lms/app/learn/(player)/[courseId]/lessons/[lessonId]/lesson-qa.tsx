import { Award, CheckCircle2, CircleHelp, MessageCircle, ThumbsUp, Trash2 } from "lucide-react";

import { ConfirmButton } from "@/components/confirm-button";
import { PostAuthor as Author } from "@/components/post-author";
import type { loadCourse } from "@/lib/courses";

import { deleteQuestion, deleteReply, setAnswered, setBestAnswer, toggleVote } from "./qa-actions";
import { AskQuestionForm, ReplyForm } from "./qa-forms";

type Supabase = Awaited<ReturnType<typeof loadCourse>>["supabase"];

type Reply = { id: string; author_id: string; author_name: string; author_is_staff: boolean; body: string; created_at: string; vote_count: number };
type Question = {
  id: string;
  author_id: string;
  author_name: string;
  author_is_staff: boolean;
  title: string;
  body: string;
  is_answered: boolean;
  best_reply_id: string | null;
  reply_count: number;
  created_at: string;
  discussion_replies: Reply[];
};

export async function countLessonQuestions(supabase: Supabase, lessonId: string) {
  const { count } = await supabase
    .schema("lms")
    .from("discussion_questions")
    .select("id", { count: "exact", head: true })
    .eq("lesson_id", lessonId);
  return count ?? 0;
}

/** The Q&A tab of a lesson. */
export async function LessonQa({
  supabase,
  courseId,
  lessonId,
  userId,
  canManage,
  filter,
  openId,
}: {
  supabase: Supabase;
  courseId: string;
  lessonId: string;
  userId: string;
  canManage: boolean;
  filter: "all" | "unanswered" | "mine";
  openId?: string;
}) {
  let query = supabase
    .schema("lms")
    .from("discussion_questions")
    .select(
      "id, author_id, author_name, author_is_staff, title, body, is_answered, best_reply_id, reply_count, created_at, discussion_replies!discussion_replies_question_id_fkey(id, author_id, author_name, author_is_staff, body, created_at, vote_count)"
    )
    .eq("lesson_id", lessonId)
    .order("last_activity_at", { ascending: false })
    .order("created_at", { referencedTable: "discussion_replies", ascending: true })
    .limit(100);
  if (filter === "unanswered") query = query.eq("is_answered", false);
  if (filter === "mine") query = query.eq("author_id", userId);
  const { data } = await query;
  const questions = (data ?? []) as Question[];
  // Votes are private (RLS returns only the signed-in user's), so this is "what I upvoted".
  const replyIds = questions.flatMap((q) => q.discussion_replies.map((r) => r.id));
  const { data: myVotes } = replyIds.length
    ? await supabase.schema("lms").from("discussion_votes").select("reply_id").in("reply_id", replyIds)
    : { data: [] };
  const voted = new Set((myVotes ?? []).map((v) => v.reply_id as string));
  // The best answer first, then the most upvoted, then oldest first.
  const ordered = (q: Question) =>
    [...q.discussion_replies].sort(
      (a, b) => Number(b.id === q.best_reply_id) - Number(a.id === q.best_reply_id) || b.vote_count - a.vote_count || a.created_at.localeCompare(b.created_at),
    );

  const hidden = (id: string) => (
    <>
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="lessonId" value={lessonId} />
      <input type="hidden" name="id" value={id} />
    </>
  );
  const tab = (value: typeof filter, label: string) => (
    <a
      href={`?tab=qa${value === "all" ? "" : `&qa=${value}`}`}
      className={`rounded-full border px-3 py-1 text-xs font-medium ${
        filter === value ? "border-foreground bg-foreground text-background" : "hover:bg-muted"
      }`}
    >
      {label}
    </a>
  );

  return (
    <section className="space-y-5" aria-label="Questions and answers">
      <AskQuestionForm courseId={courseId} lessonId={lessonId} />

      <div className="flex flex-wrap gap-2">
        {tab("all", "All questions")}
        {tab("unanswered", "Unanswered")}
        {tab("mine", "My questions")}
      </div>

      {questions.length === 0 ? (
        <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          <CircleHelp className="mx-auto mb-2 h-8 w-8" aria-hidden />
          {filter === "all"
            ? "No questions yet. Stuck on something in this lesson? Ask it here and your lecturer or classmates can answer."
            : "Nothing here."}
        </div>
      ) : (
        <ul className="space-y-3">
          {questions.map((q) => {
            const canModerate = canManage || q.author_id === userId;
            return (
              <li key={q.id} id={`q-${q.id}`} className="scroll-mt-20">
                <details className="group rounded-xl border bg-card" open={q.id === openId}>
                  <summary className="flex cursor-pointer list-none gap-3 p-4">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="font-bold leading-snug group-open:text-primary">{q.title}</p>
                      <Author name={q.author_name} staff={q.author_is_staff} at={q.created_at} />
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5 text-xs">
                      {q.is_answered ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 font-semibold text-success">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Answered
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">Unanswered</span>
                      )}
                      <span className="inline-flex items-center gap-1 text-muted-foreground">
                        <MessageCircle className="h-3.5 w-3.5" aria-hidden /> {q.reply_count}
                      </span>
                    </div>
                  </summary>

                  <div className="space-y-4 border-t px-4 pb-4 pt-3">
                    {q.body ? <p className="whitespace-pre-wrap text-sm leading-relaxed">{q.body}</p> : null}

                    {canModerate ? (
                      <div className="flex flex-wrap gap-2">
                        <form action={setAnswered}>
                          {hidden(q.id)}
                          <input type="hidden" name="answered" value={String(!q.is_answered)} />
                          <button type="submit" className="rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-muted">
                            {q.is_answered ? "Mark as unanswered" : "Mark as answered"}
                          </button>
                        </form>
                        <form action={deleteQuestion}>
                          {hidden(q.id)}
                          <ConfirmButton
                            message="Delete this question and all its replies? This can't be undone."
                            className="rounded-md border px-2.5 py-1 text-xs font-medium text-destructive hover:bg-muted"
                          >
                            Delete
                          </ConfirmButton>
                        </form>
                      </div>
                    ) : null}

                    {q.discussion_replies.length ? (
                      <ul className="space-y-3 border-l-2 pl-4">
                        {ordered(q).map((r) => {
                          const best = r.id === q.best_reply_id;
                          const mine = r.author_id === userId;
                          const iVoted = voted.has(r.id);
                          return (
                            <li
                              key={r.id}
                              className={`space-y-1.5 rounded-lg p-3 ${best ? "border border-success/40 bg-success/5" : r.author_is_staff ? "bg-primary/5" : "bg-muted/50"}`}
                            >
                              {best ? (
                                <p className="inline-flex items-center gap-1 text-xs font-semibold text-success">
                                  <Award className="h-3.5 w-3.5" aria-hidden /> Best answer
                                </p>
                              ) : null}
                              <div className="flex items-start justify-between gap-2">
                                <Author name={r.author_name} staff={r.author_is_staff} at={r.created_at} />
                                {canManage || r.author_id === userId ? (
                                  <form action={deleteReply}>
                                    {hidden(r.id)}
                                    <ConfirmButton
                                      message="Delete this reply? This can't be undone."
                                      className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" aria-label="Delete reply" />
                                    </ConfirmButton>
                                  </form>
                                ) : null}
                              </div>
                              <p className="whitespace-pre-wrap text-sm leading-relaxed">{r.body}</p>
                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                {mine ? (
                                  <span className="inline-flex items-center gap-1 px-1 text-xs text-muted-foreground" title="Upvotes on your reply">
                                    <ThumbsUp className="h-3.5 w-3.5" aria-hidden /> {r.vote_count}
                                  </span>
                                ) : (
                                  <form action={toggleVote}>
                                    {hidden(r.id)}
                                    <input type="hidden" name="questionId" value={q.id} />
                                    <input type="hidden" name="voted" value={String(iVoted)} />
                                    <button
                                      type="submit"
                                      aria-pressed={iVoted}
                                      aria-label={iVoted ? `Remove your upvote (${r.vote_count})` : `Upvote this reply (${r.vote_count})`}
                                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium ${iVoted ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"}`}
                                    >
                                      <ThumbsUp className="h-3.5 w-3.5" aria-hidden /> {r.vote_count}
                                    </button>
                                  </form>
                                )}
                                {canModerate ? (
                                  <form action={setBestAnswer}>
                                    {hidden(q.id)}
                                    <input type="hidden" name="replyId" value={best ? "" : r.id} />
                                    <button type="submit" className="rounded-md px-2 py-0.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground">
                                      {best ? "Unmark best answer" : "Mark as best answer"}
                                    </button>
                                  </form>
                                ) : null}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}

                    <ReplyForm courseId={courseId} lessonId={lessonId} questionId={q.id} />
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
