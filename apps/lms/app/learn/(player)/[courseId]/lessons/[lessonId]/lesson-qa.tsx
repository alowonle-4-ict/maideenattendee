import { CheckCircle2, CircleHelp, MessageCircle, Trash2 } from "lucide-react";

import { ConfirmButton } from "@/components/confirm-button";
import type { loadCourse } from "@/lib/courses";

import { deleteQuestion, deleteReply, setAnswered } from "./qa-actions";
import { AskQuestionForm, ReplyForm } from "./qa-forms";

type Supabase = Awaited<ReturnType<typeof loadCourse>>["supabase"];

type Reply = { id: string; author_id: string; author_name: string; author_is_staff: boolean; body: string; created_at: string };
type Question = {
  id: string;
  author_id: string;
  author_name: string;
  author_is_staff: boolean;
  title: string;
  body: string;
  is_answered: boolean;
  reply_count: number;
  created_at: string;
  discussion_replies: Reply[];
};

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
function ago(iso: string) {
  const seconds = (new Date(iso).getTime() - Date.now()) / 1000;
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ["year", 31_536_000],
    ["month", 2_592_000],
    ["week", 604_800],
    ["day", 86_400],
    ["hour", 3_600],
    ["minute", 60],
  ];
  for (const [unit, size] of steps) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  }
  return "just now";
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";
}

function Author({ name, staff, at }: { name: string; staff: boolean; at: string }) {
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <span
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
          staff ? "bg-primary text-primary-foreground" : "bg-foreground text-background"
        }`}
      >
        {initials(name)}
      </span>
      <span className="font-semibold text-foreground">{name}</span>
      {staff ? <span className="rounded bg-primary/10 px-1.5 py-0.5 font-semibold text-primary">Lecturer</span> : null}
      <span>· {ago(at)}</span>
    </div>
  );
}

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
}: {
  supabase: Supabase;
  courseId: string;
  lessonId: string;
  userId: string;
  canManage: boolean;
  filter: "all" | "unanswered" | "mine";
}) {
  let query = supabase
    .schema("lms")
    .from("discussion_questions")
    .select(
      "id, author_id, author_name, author_is_staff, title, body, is_answered, reply_count, created_at, discussion_replies(id, author_id, author_name, author_is_staff, body, created_at)"
    )
    .eq("lesson_id", lessonId)
    .order("last_activity_at", { ascending: false })
    .order("created_at", { referencedTable: "discussion_replies", ascending: true })
    .limit(100);
  if (filter === "unanswered") query = query.eq("is_answered", false);
  if (filter === "mine") query = query.eq("author_id", userId);
  const { data } = await query;
  const questions = (data ?? []) as Question[];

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
              <li key={q.id}>
                <details className="group rounded-xl border bg-card">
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
                        {q.discussion_replies.map((r) => (
                          <li key={r.id} className={`space-y-1.5 rounded-lg p-3 ${r.author_is_staff ? "bg-primary/5" : "bg-muted/50"}`}>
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
                          </li>
                        ))}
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
