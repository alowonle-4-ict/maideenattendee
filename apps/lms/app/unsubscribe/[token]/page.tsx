import { MailCheck, MailX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { readKind, unsubscribe, validToken, type UnsubscribeKind } from "@/lib/unsubscribe";

// Reached from the "Stop emails" link in an LMS email, without signing in.
// It asks first (a button, not the link itself) so mail scanners that open
// links don't unsubscribe people by accident.

export const metadata: Metadata = { title: "Email settings", robots: { index: false } };

const LABEL: Record<UnsubscribeKind, string> = {
  announcements: "course announcements",
  messages: "new messages from lecturers",
  reminders: "work that's due soon",
  all: "Maideen LMS notifications",
};

async function confirm(formData: FormData) {
  "use server";
  const token = String(formData.get("token") ?? "");
  const kind = readKind(formData.get("kind"));
  const ok = await unsubscribe(token, kind);
  redirect(`/unsubscribe/${encodeURIComponent(token)}?kind=${kind}&${ok ? "done=1" : "error=1"}`);
}

export default async function UnsubscribePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams?: Promise<{ kind?: string; done?: string; error?: string }>;
}) {
  const { token } = await params;
  const sp = (await searchParams) ?? {};
  const kind = readKind(sp.kind);
  const bad = !validToken(token) || !!sp.error;

  return (
    <main className="container flex min-h-screen max-w-lg flex-col items-center justify-center gap-6 py-16 text-center">
      <p className="font-display text-lg font-bold">
        Maideen <span className="text-primary">LMS</span>
      </p>
      <section className="w-full space-y-4 rounded-xl border bg-card p-8">
        {bad ? (
          <>
            <MailX className="mx-auto h-12 w-12 text-destructive" aria-hidden />
            <h1 className="text-xl font-bold">This link doesn&apos;t work</h1>
            <p className="text-sm text-muted-foreground">Sign in to change which emails you get.</p>
          </>
        ) : sp.done ? (
          <>
            <MailCheck className="mx-auto h-12 w-12 text-success" aria-hidden />
            <h1 className="text-xl font-bold">You&apos;re unsubscribed</h1>
            <p className="text-sm text-muted-foreground">
              We won&apos;t email you about {LABEL[kind]} any more. You&apos;ll still see everything in the LMS.
            </p>
          </>
        ) : (
          <>
            <h1 className="text-xl font-bold">Stop emails about {LABEL[kind]}?</h1>
            <p className="text-sm text-muted-foreground">You&apos;ll still see them when you sign in to the LMS.</p>
            <form action={confirm}>
              <input type="hidden" name="token" value={token} />
              <input type="hidden" name="kind" value={kind} />
              <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:opacity-90">
                Unsubscribe
              </button>
            </form>
          </>
        )}
        <Link href="/learn/email-settings" className="inline-block text-sm text-primary hover:underline">
          Email settings
        </Link>
      </section>
    </main>
  );
}
