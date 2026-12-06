import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import { Conversation, type ConversationMessage, type ConversationReply } from "@/components/conversation";
import { ConversationReplyForm } from "@/components/conversation-reply-form";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Message" };

/** One message to the signed-in student, with their private replies to course staff. */
export default async function InboxMessagePage({ params }: { params: Promise<{ messageId: string }> }) {
  const { messageId } = await params;
  if (!z.string().uuid().safeParse(messageId).success) notFound();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/learn/inbox/${messageId}`);

  const lms = supabase.schema("lms");
  // RLS: only a recipient (or course staff) can read the message and this conversation.
  const [{ data: recipient }, { data: message }, { data: replies }] = await Promise.all([
    lms.from("message_recipients").select("course_id").eq("message_id", messageId).eq("student_id", user.id).maybeSingle(),
    lms.from("messages").select("subject, body, sender_name, created_at, course_id").eq("id", messageId).maybeSingle(),
    lms
      .from("message_replies")
      .select("id, body, author_name, author_is_staff, created_at")
      .eq("message_id", messageId)
      .eq("student_id", user.id)
      .order("created_at"),
  ]);
  if (!recipient || !message) notFound();
  await lms.rpc("mark_message_read", { p_message_id: messageId });
  const { data: course } = await supabase.from("courses").select("code, title").eq("id", recipient.course_id).maybeSingle();

  return (
    <main className="container max-w-3xl space-y-6 py-10">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <Link href="/learn/inbox" className="text-muted-foreground hover:underline">
          ← Inbox
        </Link>
        {course ? (
          <Link href={`/learn/${recipient.course_id}`} className="font-medium text-primary hover:underline">
            {course.code} · {course.title}
          </Link>
        ) : null}
      </div>
      <Conversation message={message as ConversationMessage} replies={(replies ?? []) as ConversationReply[]} />
      <ConversationReplyForm
        courseId={recipient.course_id as string}
        messageId={messageId}
        studentId={user.id}
        hint="Only you and your course staff can see this conversation."
      />
    </main>
  );
}
