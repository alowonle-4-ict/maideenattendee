// Quiz open/close times are entered and shown in West Africa Time
// (Africa/Lagos, UTC+1 all year, no daylight saving), the institutions'
// default timezone in MaideenAttendee.

const OFFSET = "+01:00";

/** "2026-12-05T09:00" from a datetime-local input → ISO timestamp, or null. */
export function fromLagosInput(value: string | null | undefined): string | null {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(`${value}:00${OFFSET}`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** ISO timestamp → "2026-12-05T09:00" for a datetime-local input. */
export function toLagosInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(Date.parse(iso) + 60 * 60 * 1000);
  return date.toISOString().slice(0, 16);
}
