import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

// Unsubscribe links work without signing in: the token in the link is the
// only proof, so it's long, random and checked by the database.

export type UnsubscribeKind = "announcements" | "messages" | "reminders" | "all";

export function readKind(value: unknown): UnsubscribeKind {
  return value === "announcements" || value === "messages" || value === "reminders" ? value : "all";
}

export function validToken(token: string): boolean {
  return /^[0-9a-f]{32,128}$/i.test(token);
}

/** True if the token was found and that kind of email is now off. */
export async function unsubscribe(token: string, kind: UnsubscribeKind): Promise<boolean> {
  if (!validToken(token)) return false;
  const { data, error } = await createAdminClient().schema("lms").rpc("unsubscribe_email", { p_token: token, p_kind: kind });
  return !error && data === true;
}
