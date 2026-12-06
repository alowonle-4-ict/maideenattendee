import { NextResponse } from "next/server";

import { emailConfigured, sendDueReminders } from "@/lib/email";

// Daily due-date reminders, called by Vercel Cron (see vercel.json). Vercel
// sends "Authorization: Bearer <CRON_SECRET>"; anything else is refused, so
// nobody else can trigger a mail run.

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!emailConfigured()) return NextResponse.json({ skipped: "RESEND_API_KEY is not set", students: 0, items: 0 });
  try {
    return NextResponse.json(await sendDueReminders());
  } catch (e) {
    console.error("reminder run failed", e);
    return NextResponse.json({ error: "Reminder run failed" }, { status: 500 });
  }
}
