// Email content for LMS notifications. Pure functions, so they can be tested
// without sending anything. Every email links back to the LMS and carries a
// one-click unsubscribe link for its kind.

import { plainText } from "./search.ts";

export type EmailKind = "announcements" | "messages" | "reminders";
/** `oneClickUrl` takes a POST with no confirmation (RFC 8058); `unsubscribeUrl` is the page people click. */
export type Email = { to: string; subject: string; html: string; text: string; unsubscribeUrl: string; oneClickUrl: string };

export const BATCH_SIZE = 100;

const BRAND = "#0f766e";

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export function chunk<T>(items: T[], size = BATCH_SIZE): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Looks like a deliverable address; anything else is skipped rather than sent. */
export function isEmail(value: string | null | undefined): value is string {
  return !!value && value.length <= 254 && /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/.test(value);
}

/** Absolute URL from the LMS base and a path. */
export function absolute(base: string, path: string): string {
  return `${base.replace(/\/+$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
}

export function unsubscribeUrl(base: string, token: string, kind: EmailKind): string {
  return absolute(base, `/unsubscribe/${encodeURIComponent(token)}?kind=${kind}`);
}

export function oneClickUrl(base: string, token: string, kind: EmailKind): string {
  return absolute(base, `/api/unsubscribe/${encodeURIComponent(token)}?kind=${kind}`);
}

const KIND_LABEL: Record<EmailKind, string> = {
  announcements: "course announcements",
  messages: "new messages from lecturers",
  reminders: "due-date reminders",
};

function layout({ heading, preheader, content, button, footer }: { heading: string; preheader: string; content: string; button: { label: string; url: string }; footer: string }) {
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(heading)}</title></head>
<body style="margin:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b">
<span style="display:none;max-height:0;overflow:hidden">${escapeHtml(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:${BRAND};padding:16px 24px;color:#ffffff;font-size:18px;font-weight:bold">Maideen LMS</td></tr>
<tr><td style="padding:24px">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3">${escapeHtml(heading)}</h1>
${content}
<p style="margin:24px 0 0"><a href="${escapeHtml(button.url)}" style="display:inline-block;background:${BRAND};color:#ffffff;text-decoration:none;font-weight:bold;padding:10px 18px;border-radius:8px">${escapeHtml(button.label)}</a></p>
</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #e4e4e7;font-size:12px;line-height:1.5;color:#71717a">${footer}</td></tr>
</table></td></tr></table></body></html>`;
}

function footerHtml(kind: EmailKind, unsub: string, settings: string, why: string) {
  return `${escapeHtml(why)}<br><a href="${escapeHtml(unsub)}" style="color:#71717a">Stop emails about ${KIND_LABEL[kind]}</a> · <a href="${escapeHtml(settings)}" style="color:#71717a">Email settings</a>`;
}

function footerText(kind: EmailKind, unsub: string, settings: string, why: string) {
  return `--\n${why}\nStop emails about ${KIND_LABEL[kind]}: ${unsub}\nEmail settings: ${settings}`;
}

export type CourseRef = { code: string; title: string };

/** An announcement, emailed to one student. `bodyHtml` must already be sanitized. */
export function announcementEmail(o: {
  to: string;
  base: string;
  token: string;
  course: CourseRef;
  courseId: string;
  title: string;
  bodyHtml: string;
  authorName: string;
}): Email {
  const url = absolute(o.base, `/learn/${o.courseId}/announcements`);
  const settings = absolute(o.base, "/learn/email-settings");
  const unsub = unsubscribeUrl(o.base, o.token, "announcements");
  const why = `You're getting this because you're registered for ${o.course.code} on Maideen LMS.`;
  const text = plainText(o.bodyHtml);
  const author = o.authorName || "Course staff";
  return {
    to: o.to,
    unsubscribeUrl: unsub,
    oneClickUrl: oneClickUrl(o.base, o.token, "announcements"),
    subject: `[${o.course.code}] ${o.title}`.slice(0, 250),
    html: layout({
      heading: o.title,
      preheader: text.slice(0, 140),
      content: `<p style="margin:0 0 16px;font-size:13px;color:#71717a">${escapeHtml(author)} posted in ${escapeHtml(o.course.code)} · ${escapeHtml(o.course.title)}</p><div style="font-size:15px;line-height:1.6">${o.bodyHtml}</div>`,
      button: { label: "Open in Maideen LMS", url },
      footer: footerHtml("announcements", unsub, settings, why),
    }),
    text: `${o.title}\n${author} posted in ${o.course.code} · ${o.course.title}\n\n${text}\n\nOpen in Maideen LMS: ${url}\n\n${footerText("announcements", unsub, settings, why)}`,
  };
}

/** A private message from course staff, emailed to one recipient. */
export function messageEmail(o: {
  to: string;
  base: string;
  token: string;
  course: CourseRef;
  messageId: string;
  subject: string;
  body: string;
  senderName: string;
}): Email {
  const url = absolute(o.base, `/learn/inbox/${o.messageId}`);
  const settings = absolute(o.base, "/learn/email-settings");
  const unsub = unsubscribeUrl(o.base, o.token, "messages");
  const sender = o.senderName || "Course staff";
  const why = `${sender} sent you a private message in ${o.course.code} on Maideen LMS.`;
  const paragraphs = o.body
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  return {
    to: o.to,
    unsubscribeUrl: unsub,
    oneClickUrl: oneClickUrl(o.base, o.token, "messages"),
    subject: `[${o.course.code}] ${o.subject}`.slice(0, 250),
    html: layout({
      heading: o.subject,
      preheader: o.body.slice(0, 140),
      content: `<p style="margin:0 0 16px;font-size:13px;color:#71717a">From ${escapeHtml(sender)} · ${escapeHtml(o.course.code)} · ${escapeHtml(o.course.title)}</p><div style="font-size:15px;line-height:1.6">${paragraphs}</div><p style="margin:16px 0 0;font-size:13px;color:#71717a">Reply in Maideen LMS; replies to this email aren't read.</p>`,
      button: { label: "Read and reply", url },
      footer: footerHtml("messages", unsub, settings, why),
    }),
    text: `${o.subject}\nFrom ${sender} · ${o.course.code} · ${o.course.title}\n\n${o.body}\n\nRead and reply: ${url}\n(Replies to this email aren't read.)\n\n${footerText("messages", unsub, settings, why)}`,
  };
}

export type ReminderItem = { kind: "assignment" | "quiz" | "peer_review"; courseCode: string; title: string; dueAt: string; path: string };

const REMINDER_VERB: Record<ReminderItem["kind"], string> = {
  assignment: "Submit assignment",
  quiz: "Take quiz",
  peer_review: "Write your peer reviews for",
};

const lagos = new Intl.DateTimeFormat("en-NG", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" });

/** When something is due, in Lagos time. */
export function dueLabel(iso: string): string {
  return lagos.format(new Date(iso));
}

/** One digest per student of unfinished work due in the next 24 hours, soonest first. */
export function reminderEmail(o: { to: string; base: string; token: string; items: ReminderItem[] }): Email {
  const items = [...o.items].sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const settings = absolute(o.base, "/learn/email-settings");
  const unsub = unsubscribeUrl(o.base, o.token, "reminders");
  const why = "You're getting this because you have unfinished work due soon on Maideen LMS.";
  const n = items.length;
  const heading = n === 1 ? "1 thing is due in the next 24 hours" : `${n} things are due in the next 24 hours`;
  const first = items[0];
  const subject = n === 1 && first ? `Due soon: [${first.courseCode}] ${first.title}` : `Due soon: ${n} items in the next 24 hours`;
  const rows = items
    .map(
      (i) =>
        `<tr><td style="padding:10px 0;border-bottom:1px solid #e4e4e7"><a href="${escapeHtml(absolute(o.base, i.path))}" style="color:${BRAND};font-weight:bold;text-decoration:none">${escapeHtml(`${REMINDER_VERB[i.kind]} ${i.title}`)}</a><br><span style="font-size:13px;color:#71717a">${escapeHtml(i.courseCode)} · due ${escapeHtml(dueLabel(i.dueAt))}</span></td></tr>`,
    )
    .join("");
  return {
    to: o.to,
    unsubscribeUrl: unsub,
    oneClickUrl: oneClickUrl(o.base, o.token, "reminders"),
    subject: subject.slice(0, 250),
    html: layout({
      heading,
      preheader: items.map((i) => `${i.courseCode} ${i.title}`).join(", ").slice(0, 140),
      content: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:15px;line-height:1.5">${rows}</table>`,
      button: { label: "Open Maideen LMS", url: absolute(o.base, "/learn") },
      footer: footerHtml("reminders", unsub, settings, why),
    }),
    text: [
      heading,
      "",
      ...items.map((i) => `- ${REMINDER_VERB[i.kind]} ${i.title} (${i.courseCode}), due ${dueLabel(i.dueAt)}\n  ${absolute(o.base, i.path)}`),
      "",
      footerText("reminders", unsub, settings, why),
    ].join("\n"),
  };
}
