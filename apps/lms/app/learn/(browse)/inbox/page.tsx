import { Inbox } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { ago } from "@/components/post-author";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Inbox" };

type Row = {
  message_id: string;
  course_id: string;
  read_at: string | null;
  last_activity_at: string;
  message: { subject: string; body: string; sender_name: string } | null;
};

/** Messages course staff have sent the signed-in student, newest activity first. */
export default async function InboxPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/learn/inbox");

  // RLS returns only this student's own conversations, in courses they can see.
  const { data } = await supabase
    .schema("lms")
    .from("message_recipients")
    .select("message_id, course_id, read_at, last_activity_at, message:messages(subject, body, sender_name)")
    .eq("student_id", user.id)
    .order("last_activity_at", { ascending: false })
    .limit(200);
  const rows = ((data ?? []) as unknown as Row[]).filter((r) => r.message);
  const courseIds = [...new Set(rows.map((r) => r.course_id))];
  const { data: courses } = courseIds.length
    ? await supabase.from("courses").select("id, code").in("id", courseIds)
    : { data: [] as { id: string; code: string }[] };
  const code = new Map((courses ?? []).map((c) => [c.id as string, c.code as string]));
  const unread = rows.filter((r) => !r.read_at).length;

  return (
    <>
      <section className="bg-slate-900 text-white">
        <div className="container py-10">
          <h1 className="font-display text-3xl font-bold sm:text-4xl">Inbox</h1>
          <p className="mt-2 text-slate-300">
            Private messages from your lecturers.{unread ? ` ${unread} unread.` : ""}{" "}
            <Link href="/learn/email-settings" className="text-primary hover:underline">
              Email settings
            </Link>
          </p>
        </div>
      </section>
      <main className="container max-w-3xl py-8">
        {rows.length === 0 ? (
          <div className="space-y-2 rounded-xl border border-dashed p-10 text-center">
            <Inbox className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden />
            <p className="font-semibold">No messages yet</p>
            <p className="text-sm text-muted-foreground">When a lecturer sends you a message, it appears here.</p>
          </div>
        ) : (
          <ul className="divide-y overflow-hidden rounded-xl border">
            {rows.map((r) => (
              <li key={r.message_id}>
                <Link href={`/learn/inbox/${r.message_id}`} className={`flex gap-3 px-4 py-3 hover:bg-muted/60 ${r.read_at ? "" : "bg-primary/5"}`}>
                  <span className={`mt-2 h-2 w-2 shrink-0 rounded-full ${r.read_at ? "bg-transparent" : "bg-primary"}`} aria-label={r.read_at ? undefined : "Unread"} />
                  <span className="min-w-0 flex-1 space-y-0.5">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className={`truncate ${r.read_at ? "font-medium" : "font-bold"}`}>{r.message!.subject}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{ago(r.last_activity_at)}</span>
                    </span>
                    <span className="block truncate text-sm text-muted-foreground">
                      <span className="font-semibold text-foreground/80">{code.get(r.course_id) ?? "Course"}</span> · {r.message!.sender_name || "Course staff"} ·{" "}
                      {r.message!.body}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
