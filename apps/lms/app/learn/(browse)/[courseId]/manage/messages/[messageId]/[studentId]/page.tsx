import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { Conversation, type ConversationMessage, type ConversationReply } from "@/components/conversation";
import { ConversationReplyForm } from "@/components/conversation-reply-form";
import { loadCourse } from "@/lib/courses";
import { loadRoster } from "@/lib/roster";

export const metadata: Metadata = { title: "Conversation" };

/** Course staff's view of one student's private conversation about a message. */
export default async function StaffConversationPage({
  params,
}: {
  params: Promise<{ courseId: string; messageId: string; studentId: string }>;
}) {
  const { courseId, messageId, studentId } = await params;
  const uuid = z.string().uuid();
  if (!uuid.safeParse(messageId).success || !uuid.safeParse(studentId).success) notFound();
  const { supabase, course, canManage } = await loadCourse(courseId);
  if (!canManage) notFound();
  const lms = supabase.schema("lms");
  const [{ data: message }, { data: recipient }, { data: replies }, roster] = await Promise.all([
    lms.from("messages").select("subject, body, sender_name, created_at").eq("id", messageId).eq("course_id", course.id).maybeSingle(),
    lms.from("message_recipients").select("read_at").eq("message_id", messageId).eq("student_id", studentId).maybeSingle(),
    lms
      .from("message_replies")
      .select("id, body, author_name, author_is_staff, created_at")
      .eq("message_id", messageId)
      .eq("student_id", studentId)
      .order("created_at"),
    loadRoster(course.id),
  ]);
  if (!message || !recipient) notFound();
  await lms.rpc("mark_thread_seen", { p_message_id: messageId, p_student_id: studentId });
  const student = roster.find((r) => r.studentId === studentId);

  return (
    <main className="container max-w-3xl space-y-6 py-10">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <Link href={`/learn/${course.id}/manage/messages/${messageId}`} className="text-muted-foreground hover:underline">
          ← All students for this message
        </Link>
        <span className="text-muted-foreground">
          With <span className="font-medium text-foreground">{student?.name ?? "Former student"}</span>
          {student?.matric ? ` · ${student.matric}` : ""} · {recipient.read_at ? "read" : "not read yet"}
        </span>
      </div>
      <Conversation message={message as ConversationMessage} replies={(replies ?? []) as ConversationReply[]} />
      <ConversationReplyForm
        courseId={course.id}
        messageId={messageId}
        studentId={studentId}
        hint="Only this student and course staff can see this conversation."
      />
    </main>
  );
}
