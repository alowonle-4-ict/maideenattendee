// Pure helpers for live classes (tested in live-utils.test.ts).

export type LiveProvider = "zoom" | "google_meet";

/** Students can join from this long before the start. */
export const JOIN_EARLY_MINUTES = 15;

/**
 * Checks a pasted meeting link: https only, and on Zoom or Google Meet so a
 * typo or a malicious link can't send students somewhere else.
 */
export function parseMeetingUrl(input: string): { ok: true; url: string; provider: LiveProvider } | { ok: false; message: string } {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return { ok: false, message: "Paste the full meeting link, starting with https://" };
  }
  if (url.protocol !== "https:") return { ok: false, message: "The meeting link must start with https://" };

  const host = url.hostname.toLowerCase();
  if (host === "zoom.us" || host.endsWith(".zoom.us")) {
    if (!/^\/(j|w|my|s)\//.test(url.pathname)) return { ok: false, message: "That doesn't look like a Zoom meeting link." };
    return { ok: true, url: url.toString(), provider: "zoom" };
  }
  if (host === "meet.google.com") {
    if (!/^\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(url.pathname) && !url.pathname.startsWith("/lookup/")) {
      return { ok: false, message: "That doesn't look like a Google Meet link (e.g. meet.google.com/abc-defg-hij)." };
    }
    return { ok: true, url: url.toString(), provider: "google_meet" };
  }
  return { ok: false, message: "Use a Zoom (zoom.us) or Google Meet (meet.google.com) link." };
}

export type LiveState = "upcoming" | "joinable" | "ended";

/** Where a class is in its life: before the join window, joinable, or over. */
export function liveState(startsAt: string, durationMinutes: number, now = Date.now()): LiveState {
  const start = Date.parse(startsAt);
  const end = start + durationMinutes * 60_000;
  if (now < start - JOIN_EARLY_MINUTES * 60_000) return "upcoming";
  if (now <= end) return "joinable";
  return "ended";
}

export function liveEnd(startsAt: string, durationMinutes: number) {
  return new Date(Date.parse(startsAt) + durationMinutes * 60_000).toISOString();
}
