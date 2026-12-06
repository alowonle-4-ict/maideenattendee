import { CheckCircle2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Email settings" };

async function save(formData: FormData) {
  "use server";
  const supabase = await createClient();
  const { error } = await supabase.schema("lms").rpc("set_email_preferences", {
    p_announcements: formData.get("announcements") === "on",
    p_messages: formData.get("messages") === "on",
    p_reminders: formData.get("reminders") === "on",
  });
  redirect(`/learn/email-settings?${error ? "error=1" : "saved=1"}`);
}

/** Which LMS emails the signed-in user gets. */
export default async function EmailSettingsPage({ searchParams }: { searchParams?: Promise<{ saved?: string; error?: string }> }) {
  const sp = (await searchParams) ?? {};
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/learn/email-settings");
  const { data } = await supabase.schema("lms").rpc("my_email_preferences");
  const prefs = ((data ?? []) as { announcements: boolean; messages: boolean; reminders: boolean }[])[0] ?? { announcements: true, messages: true, reminders: true };

  return (
    <main className="container max-w-2xl space-y-6 py-10">
      <div className="space-y-1">
        <Link href="/learn/inbox" className="text-sm text-muted-foreground hover:underline">
          ← Inbox
        </Link>
        <h1 className="font-display text-3xl font-bold">Email settings</h1>
        <p className="text-muted-foreground">Choose what Maideen LMS emails you about. You&apos;ll always see everything when you sign in.</p>
      </div>
      {sp.saved ? (
        <p role="status" className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/5 px-4 py-3 text-sm">
          <CheckCircle2 className="h-4 w-4 text-success" aria-hidden /> Saved.
        </p>
      ) : sp.error ? (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          Couldn&apos;t save your settings. Try again.
        </p>
      ) : null}
      <form action={save} className="space-y-4 rounded-xl border bg-card p-5">
        <label className="flex items-start gap-3">
          <input type="checkbox" name="announcements" defaultChecked={prefs.announcements} className="mt-1 h-4 w-4" />
          <span>
            <span className="block font-medium">Course announcements</span>
            <span className="block text-sm text-muted-foreground">When a lecturer emails an announcement to your course.</span>
          </span>
        </label>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="messages" defaultChecked={prefs.messages} className="mt-1 h-4 w-4" />
          <span>
            <span className="block font-medium">Messages from lecturers</span>
            <span className="block text-sm text-muted-foreground">When a lecturer sends you a private message.</span>
          </span>
        </label>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="reminders" defaultChecked={prefs.reminders} className="mt-1 h-4 w-4" />
          <span>
            <span className="block font-medium">Due-date reminders</span>
            <span className="block text-sm text-muted-foreground">
              A morning email listing assignments, quizzes and peer reviews due in the next 24 hours that you haven't done.
            </span>
          </span>
        </label>
        <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:opacity-90">
          Save
        </button>
      </form>
    </main>
  );
}
