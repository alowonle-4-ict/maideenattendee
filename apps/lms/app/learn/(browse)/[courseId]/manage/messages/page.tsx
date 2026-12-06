import { Mail, MessageSquareReply, PenSquare } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ago } from "@/components/post-author";
import { loadCourse } from "@/lib/courses";

export const metadata: Metadata = { title: "Messages" };

type Row = {
  id: string;
  subject: string;
  sender_name: string;
  created_at: string;
  recipients: { read_at: string | null; staff_unread: boolean; last_activity_at: string }[];
};

/** Messages course staff have sent in this course, with read and reply counts. */
export default async function MessagesPage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const { supabase, course, canManage } = await loadCourse(courseId);
  if (!canManage) notFound();
  const { data } = await supabase
    .schema("lms")
    .from("messages")
    .select("id, subject, sender_name, created_at, recipients:message_recipients(read_at, staff_unread, last_activity_at)")
    .eq("course_id", course.id)
    .order("created_at", { ascending: false })
    .limit(200);
  const messages = ((data ?? []) as unknown as Row[]).map((m) => ({
    ...m,
    total: m.recipients.length,
    read: m.recipients.filter((r) => r.read_at).length,
    waiting: m.recipients.filter((r) => r.staff_unread).length,
    latest: m.recipients.reduce((at, r) => (r.last_activity_at > at ? r.last_activity_at : at), m.created_at),
  }));
  const waiting = messages.reduce((n, m) => n + m.waiting, 0);

  return (
    <main className="container max-w-4xl space-y-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <Link href={`/learn/${course.id}/manage`} className="text-sm text-muted-foreground hover:underline">
            ← Back to manage {course.code}
          </Link>
          <h1 className="font-display text-3xl font-bold">Messages</h1>
          <p className="text-muted-foreground">
            Private messages to students.{waiting ? ` ${waiting} repl${waiting === 1 ? "y" : "ies"} waiting for you.` : ""}
          </p>
        </div>
        <Link
          href={`/learn/${course.id}/manage/messages/new`}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:opacity-90"
        >
          <PenSquare className="h-4 w-4" aria-hidden /> New message
        </Link>
      </div>

      {messages.length === 0 ? (
        <div className="space-y-2 rounded-xl border border-dashed p-10 text-center">
          <Mail className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden />
          <p className="font-semibold">No messages yet</p>
          <p className="text-sm text-muted-foreground">
            Message one student, a few, or the whole class. The progress report can also start a message to everyone who needs attention.
          </p>
        </div>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border">
          {messages.map((m) => (
            <li key={m.id}>
              <Link href={`/learn/${course.id}/manage/messages/${m.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-muted/60">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{m.subject}</span>
                  <span className="block text-xs text-muted-foreground">
                    {m.sender_name || "Course staff"} · sent {ago(m.created_at)}
                    {m.latest !== m.created_at ? ` · last activity ${ago(m.latest)}` : ""}
                  </span>
                </span>
                <span className="text-xs text-muted-foreground">
                  {m.total} student{m.total === 1 ? "" : "s"} · {m.read} read
                </span>
                {m.waiting ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">
                    <MessageSquareReply className="h-3 w-3" aria-hidden /> {m.waiting} new repl{m.waiting === 1 ? "y" : "ies"}
                  </span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
