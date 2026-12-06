// CSV that opens cleanly in Excel: a BOM so accented names show correctly,
// every field quoted, CRLF line ends, and values that look like formulas
// ("=HYPERLINK(...)", "+123") prefixed with ' so they can't run.

export type Cell = string | number | null | undefined;

export function csvCell(value: Cell): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function toCsv(header: string[], rows: Cell[][]): string {
  return "﻿" + [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
