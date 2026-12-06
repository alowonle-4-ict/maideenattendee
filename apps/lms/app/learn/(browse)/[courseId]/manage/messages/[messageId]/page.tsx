import { CheckCircle2, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { ago } from "@/components/post-author";
import { loadCourse } from "@/lib/courses";
import { loadRoster } from "@/lib/roster";

import { deleteMessage } from "../actions";

export const metadata: Metadata = { title: "Message" };

type Recipient = { student_id: string; read_at: string | null; staff_unread: boolean; last_activity_at: string };

/** One sent message: who got it, who has read it, and each student's private conversation. */
export default async function SentMessagePage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string; messageId: string }>;
  searchParams?: Promise<{ sent?: string }>;
}) {
  const { courseId, messageId } = await params;
  const { sent } = (await searchParams) ?? {};
  if (!z.string().uuid().safeParse(messageId).success) notFound();
  const { supabase, course, canManage } = await loadCourse(courseId);
  if (!canManage) notFound();
  const lms = supabase.schema("lms");
  const [{ data: message }, { data: recipients }, { data: replies }, roster] = await Promise.all([
    lms.from("messages").select("subject, body, sender_name, created_at").eq("id", messageId).eq("course_id", course.id).maybeSingle(),
    lms.from("message_recipients").select("student_id, read_at, staff_unread, last_activity_at").eq("message_id", messageId),
    lms.from("message_replies").select("student_id").eq("message_id", messageId),
    loadRoster(course.id),
  ]);
  if (!message) notFound();

  const names = new Map(roster.map((r) => [r.studentId, r]));
  const replyCount = new Map<string, number>();
  for (const r of replies ?? []) replyCount.set(r.student_id as string, (replyCount.get(r.student_id as string) ?? 0) + 1);
  const rows = ((recipients ?? []) as Recipient[])
    .map((r) => ({ ...r, name: names.get(r.student_id)?.name ?? "Former student", matric: names.get(r.student_id)?.matric ?? null, replies: replyCount.get(r.student_id) ?? 0 }))
    .sort((a, b) => Number(b.staff_unread) - Number(a.staff_unread) || b.last_activity_at.localeCompare(a.last_activity_at) || a.name.localeCompare(b.name));
  const read = rows.filter((r) => r.read_at).length;

  return (
    <main className="container max-w-4xl space-y-6 py-10">
      <Link href={`/learn/${course.id}/manage/messages`} className="text-sm text-muted-foreground hover:underline">
        ← Messages
      </Link>
      {sent ? (
        <p role="status" className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/5 px-4 py-3 text-sm">
          <CheckCircle2 className="h-4 w-4 text-success" aria-hidden /> Sent to {rows.length} student{rows.length === 1 ? "" : "s"}.
        </p>
      ) : null}

      <article className="space-y-3 rounded-xl border bg-card p-5">
        <p className="text-xs text-muted-foreground">
          {message.sender_name || "Course staff"} · sent {ago(message.created_at as string)}
        </p>
        <h1 className="font-display text-2xl font-bold">{message.subject}</h1>
        <p className="whitespace-pre-wrap leading-relaxed">{message.body}</p>
      </article>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-bold">
          Students <span className="text-base font-normal text-muted-foreground">· {read} of {rows.length} read</span>
        </h2>
        <ul className="divide-y overflow-hidden rounded-xl border">
          {rows.map((r) => (
            <li key={r.student_id}>
              <Link
                href={`/learn/${course.id}/manage/messages/${messageId}/${r.student_id}`}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm hover:bg-muted/60"
              >
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{r.name}</span>
                  {r.matric ? <span className="text-muted-foreground"> · {r.matric}</span> : null}
                </span>
                <span className="text-xs text-muted-foreground">{r.read_at ? `Read ${ago(r.read_at)}` : "Unread"}</span>
                <span className="text-xs text-muted-foreground">
                  {r.replies} repl{r.replies === 1 ? "y" : "ies"}
                </span>
                {r.staff_unread ? <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">New reply</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <form action={deleteMessage} className="border-t pt-4">
        <input type="hidden" name="courseId" value={course.id} />
        <input type="hidden" name="messageId" value={messageId} />
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground hover:text-destructive">Delete this message</summary>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span>This removes it and every reply from all students&apos; inboxes.</span>
            <button type="submit" className="inline-flex items-center gap-2 rounded-md bg-destructive px-3 py-1.5 font-semibold text-destructive-foreground hover:opacity-90">
              <Trash2 className="h-4 w-4" aria-hidden /> Delete for everyone
            </button>
          </div>
        </details>
      </form>
    </main>
  );
}
