import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";

import { announcementEmail, chunk, isEmail, messageEmail, reminderEmail, type Email, type EmailKind, type ReminderItem } from "./email-templates.ts";

// Sends LMS notification emails through Resend. Callers have already checked
// the signed-in user manages the course (the announcement or message was
// written under RLS); these run afterwards with the service role to read
// student addresses, respect each student's email settings, and record the
// result. Every email goes to one student, so nobody sees other addresses.

export function emailConfigured(): boolean {
  return Boolean(env.resendKey && env.serviceRole);
}

type Recipient = { id: string; email: string; token: string };

/** Students among `ids` with an address who haven't turned this kind of email off. */
async function recipients(ids: string[], kind: EmailKind): Promise<Recipient[]> {
  if (!ids.length) return [];
  const admin = createAdminClient();
  const [{ data: profiles }, { data: settings, error }] = await Promise.all([
    admin.from("profiles").select("id, email").in("id", ids),
    admin.schema("lms").rpc("email_settings_for", { p_user_ids: ids }),
  ]);
  if (error) throw new Error(`email settings: ${error.message}`);
  const byId = new Map(
    ((settings ?? []) as { user_id: string; announcements: boolean; messages: boolean; reminders: boolean; unsubscribe_token: string }[]).map((s) => [s.user_id, s]),
  );
  const out: Recipient[] = [];
  for (const p of profiles ?? []) {
    const s = byId.get(p.id as string);
    const email = ((p.email as string | null) ?? "").trim();
    if (s && s[kind] && isEmail(email)) out.push({ id: p.id as string, email, token: s.unsubscribe_token });
  }
  return out;
}

/** Sends in batches of 100; returns the emails Resend accepted. */
async function send<T extends Email>(emails: T[]): Promise<T[]> {
  const sent: T[] = [];
  for (const batch of chunk(emails)) {
    const res = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(
        batch.map((e) => ({
          from: env.emailFrom,
          to: [e.to],
          subject: e.subject,
          html: e.html,
          text: e.text,
          headers: { "List-Unsubscribe": `<${e.oneClickUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
        })),
      ),
    });
    if (res.ok) sent.push(...batch);
    else console.error("Resend batch failed", res.status, (await res.text()).slice(0, 500));
  }
  return sent;
}

async function courseRef(courseId: string) {
  const { data } = await createAdminClient().from("courses").select("code, title").eq("id", courseId).maybeSingle();
  return { code: (data?.code as string | undefined) ?? "Course", title: (data?.title as string | undefined) ?? "" };
}

/** Emails an announcement to every registered student who wants announcement emails. */
export async function emailAnnouncement(courseId: string, announcementId: string): Promise<number> {
  if (!emailConfigured()) return 0;
  const admin = createAdminClient();
  const [{ data: a }, { data: regs }, course] = await Promise.all([
    admin.schema("lms").from("announcements").select("title, body, author_name").eq("id", announcementId).eq("course_id", courseId).maybeSingle(),
    admin.from("course_registrations").select("student_id").eq("course_id", courseId).eq("status", "registered"),
    courseRef(courseId),
  ]);
  if (!a) return 0;
  const list = await recipients((regs ?? []).map((r) => r.student_id as string), "announcements");
  const { length: sent } = await send(
    list.map((r) =>
      announcementEmail({
        to: r.email,
        base: env.lmsUrl,
        token: r.token,
        course,
        courseId,
        title: a.title as string,
        bodyHtml: (a.body as string) ?? "",
        authorName: (a.author_name as string) ?? "",
      }),
    ),
  );
  await admin.schema("lms").from("announcements").update({ emailed_count: sent, emailed_at: new Date().toISOString() }).eq("id", announcementId);
  return sent;
}

/** Emails each recipient of a staff message that it's waiting in their inbox. */
export async function emailMessage(courseId: string, messageId: string): Promise<number> {
  if (!emailConfigured()) return 0;
  const admin = createAdminClient();
  const lms = admin.schema("lms");
  const [{ data: m }, { data: to }, course] = await Promise.all([
    lms.from("messages").select("subject, body, sender_name").eq("id", messageId).eq("course_id", courseId).maybeSingle(),
    lms.from("message_recipients").select("student_id").eq("message_id", messageId),
    courseRef(courseId),
  ]);
  if (!m) return 0;
  const list = await recipients((to ?? []).map((r) => r.student_id as string), "messages");
  const sent = await send(
    list.map((r) =>
      messageEmail({
        to: r.email,
        base: env.lmsUrl,
        token: r.token,
        course,
        messageId,
        subject: m.subject as string,
        body: m.body as string,
        senderName: (m.sender_name as string) ?? "",
      }),
    ),
  );
  return sent.length;
}

type DueRow = { user_id: string; kind: ReminderItem["kind"]; item_id: string; course_id: string; course_code: string; assignment_id: string | null; title: string; due_at: string };

function reminderPath(r: DueRow): string {
  if (r.kind === "quiz") return `/learn/${r.course_id}/assessments/${r.item_id}`;
  return `/learn/${r.course_id}/assignments/${r.assignment_id ?? r.item_id}`;
}

/**
 * The daily reminder run: one digest per student of unfinished work due in
 * the next 24 hours. Each item is logged once its email is accepted, so a
 * second run the same day sends nothing new.
 */
export async function sendDueReminders(now = new Date()): Promise<{ students: number; items: number }> {
  if (!emailConfigured()) return { students: 0, items: 0 };
  const admin = createAdminClient();
  const to = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const { data, error } = await admin.schema("lms").rpc("due_reminders", { p_from: now.toISOString(), p_to: to.toISOString() });
  if (error) throw new Error(`due reminders: ${error.message}`);
  const rows = (data ?? []) as DueRow[];
  const byUser = new Map<string, DueRow[]>();
  for (const r of rows) byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r]);
  const list = await recipients([...byUser.keys()], "reminders");
  const emails = list.map((r) => ({
    ...reminderEmail({
      to: r.email,
      base: env.lmsUrl,
      token: r.token,
      items: (byUser.get(r.id) ?? []).map((d) => ({ kind: d.kind, courseCode: d.course_code, title: d.title, dueAt: d.due_at, path: reminderPath(d) })),
    }),
    userId: r.id,
  }));
  const sent = await send(emails);
  const log = sent.flatMap((e) => (byUser.get(e.userId) ?? []).map((d) => ({ user_id: d.user_id, kind: d.kind, item_id: d.item_id })));
  if (log.length) {
    const { error: logError } = await admin.schema("lms").from("reminder_log").upsert(log, { onConflict: "user_id,kind,item_id", ignoreDuplicates: true });
    if (logError) console.error("reminder log failed", logError.message);
  }
  return { students: sent.length, items: log.length };
}
