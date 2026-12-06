// Course calendar helpers (tested in calendar.test.ts): labels and links for
// calendar items, the month grid in West Africa Time, and the .ics file that
// calendar apps subscribe to.

export type CalendarKind = "assignment_due" | "quiz_opens" | "quiz_closes" | "live_class";

export type CalendarEvent = {
  kind: CalendarKind;
  item_id: string;
  course_id: string;
  course_code: string;
  title: string;
  starts_at: string;
  ends_at: string;
};

const LAGOS_OFFSET_MS = 60 * 60 * 1000; // UTC+1 all year, no daylight saving.
const DAY = 24 * 60 * 60 * 1000;

export const KIND_LABEL: Record<CalendarKind, string> = {
  assignment_due: "Due",
  quiz_opens: "Quiz opens",
  quiz_closes: "Quiz closes",
  live_class: "Live class",
};

/** Where the item lives in the LMS. */
export function eventPath(e: Pick<CalendarEvent, "kind" | "course_id" | "item_id">): string {
  if (e.kind === "assignment_due") return `/learn/${e.course_id}/assignments/${e.item_id}`;
  if (e.kind === "live_class") return `/learn/${e.course_id}/live`;
  return `/learn/${e.course_id}/assessments/${e.item_id}`;
}

/** "2026-12-05" for an ISO time, in West Africa Time. */
export function lagosDay(iso: string): string {
  return new Date(Date.parse(iso) + LAGOS_OFFSET_MS).toISOString().slice(0, 10);
}

/** "09:00" for an ISO time, in West Africa Time. */
export function lagosTime(iso: string): string {
  return new Date(Date.parse(iso) + LAGOS_OFFSET_MS).toISOString().slice(11, 16);
}

/** A "2026-12" month from ?m=, or the current month in West Africa Time. */
export function parseMonth(value: string | undefined, now = Date.now()): { year: number; month: number } {
  const m = value ? /^(\d{4})-(\d{2})$/.exec(value) : null;
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    if (year >= 2000 && year <= 2100 && month >= 1 && month <= 12) return { year, month };
  }
  const today = lagosDay(new Date(now).toISOString());
  return { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) };
}

export function monthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function shiftMonth(year: number, month: number, by: number): { year: number; month: number } {
  const index = year * 12 + (month - 1) + by;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** The month's start and end as UTC instants (West Africa midnight). */
export function monthRange(year: number, month: number): { from: string; to: string } {
  const next = shiftMonth(year, month, 1);
  const from = Date.UTC(year, month - 1, 1) - LAGOS_OFFSET_MS;
  const to = Date.UTC(next.year, next.month - 1, 1) - LAGOS_OFFSET_MS;
  return { from: new Date(from).toISOString(), to: new Date(to).toISOString() };
}

/**
 * Weeks (Monday first) covering the month, as "YYYY-MM-DD" days; days from
 * the neighbouring months fill the first and last weeks.
 */
export function monthGrid(year: number, month: number): string[][] {
  const first = Date.UTC(year, month - 1, 1);
  const mondayOffset = (new Date(first).getUTCDay() + 6) % 7;
  const start = first - mondayOffset * DAY;
  const next = shiftMonth(year, month, 1);
  const end = Date.UTC(next.year, next.month - 1, 1);
  const weeks: string[][] = [];
  for (let day = start; day < end; day += 7 * DAY) {
    weeks.push(Array.from({ length: 7 }, (_, i) => new Date(day + i * DAY).toISOString().slice(0, 10)));
  }
  return weeks;
}

/** Events by West Africa day, each day in time order. */
export function groupByDay(events: CalendarEvent[]): Map<string, CalendarEvent[]> {
  const days = new Map<string, CalendarEvent[]>();
  for (const e of [...events].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))) {
    const key = lagosDay(e.starts_at);
    days.set(key, [...(days.get(key) ?? []), e]);
  }
  return days;
}

// ---------------------------------------------------------------- iCalendar

function icsText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

function icsTime(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** Lines longer than 75 octets continue on the next line after a space (RFC 5545). */
function fold(line: string): string {
  const bytes = new TextEncoder();
  if (bytes.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  for (const ch of line) {
    const limit = parts.length ? 74 : 75;
    if (bytes.encode(current + ch).length > limit) {
      parts.push(current);
      current = ch;
    } else current += ch;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

/** The user's calendar as an .ics file for calendar apps. */
export function buildIcs(events: CalendarEvent[], origin: string, now = Date.now()): string {
  const stamp = icsTime(new Date(now).toISOString());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Maideen LMS//Course calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Maideen LMS",
    "X-WR-TIMEZONE:Africa/Lagos",
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
    "X-PUBLISHED-TTL:PT6H",
  ];
  for (const e of events) {
    const url = `${origin}${eventPath(e)}`;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.kind}-${e.item_id}@maideen-lms`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${icsTime(e.starts_at)}`,
      `DTEND:${icsTime(e.ends_at)}`,
      `SUMMARY:${icsText(`${KIND_LABEL[e.kind]}: ${e.title} (${e.course_code})`)}`,
      `DESCRIPTION:${icsText(`${e.course_code} on Maideen LMS\n${url}`)}`,
      `URL:${url}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
