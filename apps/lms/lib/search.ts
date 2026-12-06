// Course search helpers (tested in search.test.ts): cleaning the query,
// building safe PostgREST filters, and short highlighted snippets.

export const MIN_QUERY = 2;
export const MAX_QUERY = 100;

/** The trimmed query with spaces collapsed, or null when too short to search. */
export function cleanQuery(raw: string | undefined | null): string | null {
  const q = (raw ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_QUERY);
  return q.length >= MIN_QUERY ? q : null;
}

/**
 * An ilike pattern for PostgREST's or=() filter. Characters that would break
 * the filter syntax (commas, brackets, quotes) become wildcards, and SQL
 * wildcards typed by the user are matched literally.
 */
export function ilikePattern(q: string): string {
  const escaped = q.replace(/[\\%_]/g, (c) => `\\${c}`).replace(/[,()"':]/g, "_");
  return `%${escaped}%`;
}

/** `title.ilike.<p>,body.ilike.<p>` for the given columns. */
export function orFilter(columns: string[], q: string): string {
  const p = ilikePattern(q);
  return columns.map((c) => `${c}.ilike.${p}`).join(",");
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };

/** Readable text from lesson HTML or plain text. */
export function plainText(value: string | null | undefined): string {
  return (value ?? "")
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, e: string) => ENTITIES[e] ?? " ")
    .replace(/\s+/g, " ")
    .trim();
}

export type Segment = { text: string; match: boolean };

/** Splits text into plain and matching parts (case-insensitive), for <mark>. */
export function highlight(text: string, q: string): Segment[] {
  if (!q) return [{ text, match: false }];
  const lower = text.toLowerCase();
  const needle = q.toLowerCase();
  const out: Segment[] = [];
  let from = 0;
  for (let at = lower.indexOf(needle); at !== -1; at = lower.indexOf(needle, at + needle.length)) {
    if (at > from) out.push({ text: text.slice(from, at), match: false });
    out.push({ text: text.slice(at, at + needle.length), match: true });
    from = at + needle.length;
  }
  if (from < text.length) out.push({ text: text.slice(from), match: false });
  return out.length ? out : [{ text, match: false }];
}

/** About `length` characters of text around the first match, with ellipses. */
export function snippet(value: string | null | undefined, q: string, length = 160): string {
  const text = plainText(value);
  if (text.length <= length) return text;
  const at = text.toLowerCase().indexOf(q.toLowerCase());
  if (at === -1) return `${text.slice(0, length).trimEnd()}…`;
  let start = Math.max(0, at - Math.floor((length - q.length) / 2));
  const end = Math.min(text.length, start + length);
  start = Math.max(0, end - length);
  // Don't cut words in half.
  if (start > 0) start = text.indexOf(" ", start) + 1 || start;
  const cut = text.slice(start, end);
  const lastSpace = end < text.length ? cut.lastIndexOf(" ") : -1;
  const body = lastSpace > cut.length - 20 && lastSpace > 0 ? cut.slice(0, lastSpace) : cut;
  return `${start > 0 ? "…" : ""}${body.trim()}${end < text.length ? "…" : ""}`;
}

/** Whether the readable text (not the HTML tags) contains the query. */
export function textMatches(q: string, ...values: (string | null | undefined)[]): boolean {
  const needle = q.toLowerCase();
  return values.some((v) => plainText(v).toLowerCase().includes(needle));
}
