import { NextResponse, type NextRequest } from "next/server";

import { buildIcs, type CalendarEvent } from "@/lib/calendar";
import { createAdminClient } from "@/lib/supabase/admin";

// The private calendar feed that Google Calendar and phones subscribe to.
// Calendar apps can't sign in, so the random token in the link identifies
// the user; lms.calendar_feed applies that user's normal visibility rules.
// Unknown tokens get an empty 404 so links can't be probed.

const DAY = 24 * 60 * 60 * 1000;

export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token: raw } = await params;
  const token = raw.replace(/\.ics$/, "");
  if (!/^[0-9a-f]{64}$/.test(token)) return new NextResponse("Not found", { status: 404 });

  const now = Date.now();
  const { data, error } = await createAdminClient()
    .schema("lms")
    .rpc("calendar_feed", {
      p_token: token,
      p_from: new Date(now - 60 * DAY).toISOString(),
      p_to: new Date(now + 400 * DAY).toISOString(),
    });
  if (error) return new NextResponse("Calendar unavailable", { status: 503 });

  const events = (data ?? []) as CalendarEvent[];
  if (!events.length) {
    // Distinguish "no events yet" from "no such link" without revealing which tokens exist.
    const { count } = await createAdminClient().schema("lms").from("calendar_feeds").select("user_id", { count: "exact", head: true }).eq("token", token);
    if (!count) return new NextResponse("Not found", { status: 404 });
  }

  return new NextResponse(buildIcs(events, request.nextUrl.origin, now), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="maideen-lms.ics"',
      "Cache-Control": "private, max-age=900",
      "X-Robots-Tag": "noindex",
    },
  });
}
