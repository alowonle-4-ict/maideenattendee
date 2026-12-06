"use server";

import { createClient } from "@/lib/supabase/server";

// The signed-in user's private calendar feed link. Runs as the user; the
// database functions only ever touch the caller's own link.

export type FeedResult = { ok: true; token: string } | { ok: false; message: string };

export async function getFeedToken(): Promise<FeedResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.schema("lms").rpc("my_calendar_token");
  if (error || typeof data !== "string") return { ok: false, message: "Couldn't get your calendar link. Try again." };
  return { ok: true, token: data };
}

export async function resetFeedToken(): Promise<FeedResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.schema("lms").rpc("reset_calendar_token");
  if (error || typeof data !== "string") return { ok: false, message: "Couldn't make a new link. Try again." };
  return { ok: true, token: data };
}
