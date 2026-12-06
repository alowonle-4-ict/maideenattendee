// Turns the HTML that mammoth makes from a Word (.docx) note into the lines
// parseNote() reads, the same shape as a PDF's text (tested in
// docx-lines.test.ts):
//
// - Word heading styles: Heading 1 → section ("# "), Heading 2 → lesson
//   ("## "), Heading 3 and below → a heading inside the lesson ("### ").
//   A heading that already says "SECTION 1: ..." or "1.1 ..." is passed
//   through as typed, so both ways of writing the note work.
// - Paragraphs end with a blank line; a line break inside one starts a new line.
// - Bulleted and numbered lists become "• item" and "1) item".
// - Table rows become one line each, cells joined with " | ".
// - A YouTube link keeps its address, so "Video: Watch here" (with the words
//   linked) still finds the video.
// - Formatting (bold, italic), pictures and footnote markers are dropped.

import { parseYouTubeId } from "./youtube.ts";

const STRUCTURAL = /^(?:(?:section|module|chapter|unit|week|topic|part)\s+(?:\d{1,3}|[ivxlc]{1,7})\b|\d{1,3}\.\d{1,3}(?:\.\d{1,3})?\.?\s)/i;
const BLOCKS = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6"]);

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

const tidy = (s: string) => s.replace(/\s+/g, " ").trim();
const attr = (attrs: string, name: string) => {
  const m = new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, "i").exec(attrs);
  return m ? decode(m[1]) : null;
};

export function docxHtmlToLines(html: string): string[] {
  const out: string[] = [];
  // Text being collected for the current block, list item or table cell.
  let buffer = "";
  let block: string | null = null;
  const lists: ("ul" | "ol")[] = [];
  let inItem = false;
  let row: string[] | null = null;
  let cell: string | null = null;
  let link: { href: string; text: string } | null = null;

  const append = (text: string) => {
    if (link) link.text += text;
    else if (cell !== null) cell += text;
    else buffer += text;
  };
  // Text so far, split on the line breaks kept from <br>.
  const takeLines = () => {
    const lines = buffer.split("\n").map(tidy).filter(Boolean);
    buffer = "";
    return lines;
  };
  const emitItem = () => {
    const [first, ...rest] = takeLines();
    if (first) out.push(`${lists.at(-1) === "ol" ? "1)" : "•"} ${[first, ...rest].join(" ")}`);
  };
  const emitBlock = (tag: string) => {
    const lines = takeLines();
    if (!lines.length) return;
    if (tag === "p") {
      out.push(...lines, "");
      return;
    }
    const text = lines.join(" ");
    const level = Number(tag[1]);
    out.push(STRUCTURAL.test(text) ? text : `${level === 1 ? "#" : level === 2 ? "##" : "###"} ${text}`, "");
  };

  const tokens = /<(\/?)([a-z][a-z0-9]*)\b([^>]*)>|([^<]+)/gi;
  for (let m = tokens.exec(html); m; m = tokens.exec(html)) {
    const [, closing, rawTag, attrs, text] = m;
    if (text !== undefined) {
      append(decode(text));
      continue;
    }
    const tag = rawTag.toLowerCase();
    if (tag === "br") {
      append(cell !== null || inItem ? " " : "\n");
    } else if (tag === "a") {
      if (!closing) {
        link = { href: attr(attrs, "href") ?? "", text: "" };
      } else if (link) {
        const { href, text: words } = link;
        link = null;
        // Footnote and bookmark links (#...) carry no text worth keeping.
        if (href.startsWith("#") && /^(?:\[?\d+\]?|↑)$/.test(tidy(words))) continue;
        append(parseYouTubeId(href) && !parseYouTubeId(tidy(words)) ? ` ${href} ` : words);
      }
    } else if (tag === "ul" || tag === "ol") {
      if (!closing) {
        if (inItem) emitItem(); // the parent item's text, before its sub-list
        lists.push(tag);
      } else {
        lists.pop();
        if (!lists.length) out.push("");
      }
    } else if (tag === "li") {
      if (closing) {
        emitItem();
        inItem = false;
      } else {
        inItem = true;
        buffer = "";
      }
    } else if (tag === "tr") {
      if (!closing) row = [];
      else if (row) {
        const cells = row.map(tidy).filter(Boolean);
        if (cells.length) out.push(cells.join(" | "), "");
        row = null;
      }
    } else if (tag === "td" || tag === "th") {
      if (!closing) cell = "";
      else if (cell !== null) {
        row?.push(cell);
        cell = null;
      }
    } else if (BLOCKS.has(tag)) {
      if (cell !== null) {
        if (closing) cell += " "; // paragraphs inside a table cell
      } else if (inItem) {
        if (closing) buffer += " ";
      } else if (!closing) {
        block = tag;
        buffer = "";
      } else if (block) {
        emitBlock(block);
        block = null;
      }
    }
  }
  if (buffer.trim()) out.push(...takeLines());
  return out;
}
