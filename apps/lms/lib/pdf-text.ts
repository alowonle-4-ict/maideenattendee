// Reads the text of an uploaded PDF as lines, with an empty string wherever
// there is a paragraph gap or a page break, ready for parseNote(). Works on
// PDFs saved from Word or Google Docs; scanned pages (images) have no text.

import { getDocumentProxy } from "unpdf";

type Item = { str: string; transform: number[]; width: number; height: number; hasEOL?: boolean };

const PAGE_NUMBER = /^(?:page\s+)?\d{1,4}(?:\s*(?:of|\/)\s*\d{1,4})?$/i;

export async function pdfToLines(data: Uint8Array): Promise<string[]> {
  const pdf = await getDocumentProxy(data);
  const out: string[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const items = (content.items as unknown[]).filter((i): i is Item => typeof (i as Item).str === "string");

    // Group text pieces into lines by their vertical position.
    type Line = { y: number; size: number; text: string; endX: number };
    const lines: Line[] = [];
    let current: Line | null = null;
    for (const item of items) {
      const y = item.transform[5];
      const x = item.transform[4];
      const size = Math.abs(item.transform[3]) || item.height || 10;
      if (!item.str && !item.hasEOL) continue;
      if (current && Math.abs(current.y - y) <= Math.max(2, size * 0.4)) {
        // Same line: add a space when there's a visible gap between pieces.
        const gap = x - current.endX;
        if (item.str && gap > size * 0.15 && !current.text.endsWith(" ") && !item.str.startsWith(" ")) current.text += " ";
        current.text += item.str;
        current.endX = x + item.width;
        current.size = Math.max(current.size, size);
      } else if (item.str.trim()) {
        current = { y, size, text: item.str, endX: x + item.width };
        lines.push(current);
      }
    }

    // A gap clearly bigger than normal line spacing starts a new paragraph.
    let previous: Line | null = null;
    for (const line of lines) {
      const text = line.text.replace(/\s+/g, " ").trim();
      if (!text || PAGE_NUMBER.test(text)) continue;
      if (previous) {
        const gap = previous.y - line.y;
        if (gap > Math.max(previous.size, line.size) * 1.7 || gap < 0) out.push("");
      }
      out.push(text);
      previous = line;
    }
    out.push("");
  }
  await (pdf as { destroy?: () => Promise<void> }).destroy?.();
  return out;
}
