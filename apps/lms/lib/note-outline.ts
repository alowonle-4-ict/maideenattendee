// Turns the text of a lecturer's note into sections and lessons (tested in
// note-outline.test.ts). The format, also shown on the import page and in
// public/samples/lecture-note-sample.pdf:
//
//   SECTION 1: Introduction to Computing      → a course section
//   VIDEO: https://youtu.be/...               → video for the part it's under
//   Text before the first subsection          → an "Introduction" lesson
//   1.1 What is a computer?                   → a lesson in that section
//   1.1.1 Hardware                            → a heading inside the lesson
//   • bullet / - bullet / 1) item             → lists
//
// "MODULE", "CHAPTER", "UNIT", "WEEK", "TOPIC", "PART" work like SECTION,
// and Markdown headings (#, ##, ###) work too. Notes without those words
// fall back to numbered headings ("1 Introduction" followed later by
// "1.1 ...").

import { parseYouTubeId } from "./youtube.ts";

export type NoteBlock =
  | { kind: "p"; text: string }
  | { kind: "heading"; text: string }
  | { kind: "list"; ordered: boolean; items: string[] };

export type NoteLesson = {
  title: string;
  videoUrl: string | null;
  videoId: string | null;
  blocks: NoteBlock[];
};

export type NoteSection = { title: string; lessons: NoteLesson[] };

export type NoteOutline = { title: string | null; sections: NoteSection[]; warnings: string[] };

export const MAX_SECTIONS = 60;
export const MAX_LESSONS = 400;
/** Upload limit: Vercel accepts request bodies up to 4.5 MB. */
export const MAX_NOTE_BYTES = 4 * 1024 * 1024;

// "SECTION 1: Title", "Module 2 - Title", "CHAPTER 3 Title", "Week 4". A
// mixed-case line with no separator ("Week 3 covers sorting") is body text.
const SECTION_WORD_RE = /^(section|module|chapter|unit|week|topic|part)\s+(\d{1,3}|[ivxlc]{1,7})\b\s*([:.)\-–—])?\s*(.*)$/i;
const SECTION_WORD = {
  test: (line: string) => SECTION_WORD.exec(line) !== null,
  exec(line: string): [string, string, string] | null {
    const m = SECTION_WORD_RE.exec(line);
    if (!m) return null;
    const [, word, number, separator, rest] = m;
    const ok = Boolean(separator) || !rest || word === word.toUpperCase();
    return ok ? [m[0], number, rest] : null;
  },
};
const MD_SECTION = /^#\s+(.+)$/;
const SUBSECTION = /^(\d{1,3})\.(\d{1,3})\.?\s+(\S.*)$/;
const MD_SUBSECTION = /^##\s+(.+)$/;
const HEADING = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.?\s+(\S.*)$/;
const MD_HEADING = /^#{3,6}\s+(.+)$/;
const VIDEO_LINE = /^(?:video|youtube|watch)\s*(?:link)?\s*[:\-–—]\s*(.+)$/i;
const BARE_YOUTUBE = /^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com)\/\S+$/i;
const TITLE_LINE = /^(?:course\s+)?(?:note|notes|title)\s*:\s*(.+)$/i;
const BULLET = /^(?:[•▪◦●○■□➢➤►\-*–—]|||)\s*(.+)$/;
const ORDERED = /^(?:\d{1,2}|[a-z]|[ivx]{1,4})[.)]\s+(.+)$/i;
const PLAIN_NUMBERED = /^(\d{1,2})[.)]?\s+([A-Z].{1,100})$/;

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/** Joins a line broken with a hyphen ("struc-" + "ture") and otherwise adds a space. */
function joinText(a: string, b: string) {
  if (/[A-Za-z]-$/.test(a) && /^[a-z]/.test(b)) return a.slice(0, -1) + b;
  return `${a} ${b}`;
}

type SectionMatch = { number: string; title: string };

function matchSection(line: string, numbered: Set<string> | null): SectionMatch | null {
  const word = SECTION_WORD.exec(line);
  if (word) return { number: word[1], title: clean(word[2] ?? "") };
  const md = MD_SECTION.exec(line);
  if (md) return { number: "", title: clean(md[1]) };
  if (numbered) {
    const plain = PLAIN_NUMBERED.exec(line);
    if (plain && numbered.has(plain[1]) && !/[.:;,]$/.test(plain[2]) && plain[2].split(/\s+/).length <= 14) {
      return { number: plain[1], title: clean(plain[2]) };
    }
  }
  return null;
}

/**
 * Builds the outline from the note's lines. An empty string marks a
 * paragraph break (a blank line, or a gap in the PDF).
 */
export function parseNote(lines: string[]): NoteOutline {
  const warnings: string[] = [];
  const text = lines.map((l) => l.replace(/ /g, " ").trim());

  // Without SECTION/MODULE/# headings, accept "N Title" as a section only
  // when an "N.1 ..." subsection appears somewhere, so numbered lists in
  // the body aren't mistaken for sections.
  const hasWordSections = text.some((l) => SECTION_WORD.test(l) || MD_SECTION.test(l));
  const numbered = hasWordSections
    ? null
    : new Set(text.flatMap((l) => {
        const m = SUBSECTION.exec(l);
        return m && m[2] === "1" ? [m[1]] : [];
      }));

  let title: string | null = null;
  const sections: NoteSection[] = [];
  let section: NoteSection | null = null;
  let lesson: NoteLesson | null = null;
  let skippedWords = 0;
  // Paragraph or list being built.
  let para: string | null = null;
  let list: { ordered: boolean; items: string[] } | null = null;

  const flush = () => {
    if (lesson && para) lesson.blocks.push({ kind: "p", text: clean(para) });
    if (lesson && list?.items.length) lesson.blocks.push({ kind: "list", ordered: list.ordered, items: list.items.map(clean) });
    para = null;
    list = null;
  };

  const newLesson = (lessonTitle: string) => {
    flush();
    lesson = { title: lessonTitle.slice(0, 200), videoUrl: null, videoId: null, blocks: [] };
    section!.lessons.push(lesson);
    return lesson;
  };

  /** The lesson that body text or a video belongs to, creating the section's introduction if needed. */
  const currentLesson = (): NoteLesson | null => {
    if (!section) return null;
    return lesson ?? newLesson("Introduction");
  };

  for (const line of text) {
    if (!line) {
      flush();
      continue;
    }

    if (!section && !title && sections.length === 0) {
      const t = TITLE_LINE.exec(line);
      if (t) {
        title = clean(t[1]).slice(0, 200);
        continue;
      }
    }

    const sec = matchSection(line, numbered);
    if (sec) {
      flush();
      section = { title: (sec.title || `Section ${sec.number || sections.length + 1}`).slice(0, 160), lessons: [] };
      sections.push(section);
      lesson = null;
      continue;
    }

    const heading = HEADING.exec(line) ?? MD_HEADING.exec(line);
    if (heading && section) {
      const lessonForHeading = currentLesson()!;
      flush();
      lessonForHeading.blocks.push({ kind: "heading", text: clean(heading[heading.length - 1]) });
      continue;
    }

    const sub = SUBSECTION.exec(line);
    const mdSub = MD_SUBSECTION.exec(line);
    if ((sub || mdSub) && section) {
      newLesson(clean(sub ? sub[3] : mdSub![1]));
      continue;
    }

    const video = VIDEO_LINE.exec(line);
    if (video || BARE_YOUTUBE.test(line)) {
      const url = clean(video ? video[1] : line).split(" ")[0];
      const target = currentLesson();
      if (!target) {
        warnings.push(`A video link before the first section was skipped (${url}).`);
        continue;
      }
      flush();
      const id = parseYouTubeId(url);
      if (!id) {
        warnings.push(`"${target.title}" in "${section!.title}": couldn't read the YouTube link "${url}". The lesson was imported without a video.`);
      } else if (target.videoId) {
        warnings.push(`"${target.title}" in "${section!.title}" has more than one video; only the first is used.`);
      } else {
        target.videoUrl = url;
        target.videoId = id;
      }
      continue;
    }

    const target = currentLesson();
    if (!target) {
      skippedWords += line.split(/\s+/).length;
      continue;
    }

    const bullet = BULLET.exec(line);
    const ordered = bullet ? null : ORDERED.exec(line);
    if (bullet || ordered) {
      const isOrdered = !bullet;
      if (para) {
        target.blocks.push({ kind: "p", text: clean(para) });
        para = null;
      }
      if (!list || list.ordered !== isOrdered) {
        if (list?.items.length) target.blocks.push({ kind: "list", ordered: list.ordered, items: list.items.map(clean) });
        list = { ordered: isOrdered, items: [] };
      }
      list.items.push((bullet ?? ordered)![1]);
      continue;
    }

    if (list) {
      // A wrapped line continues the last list item.
      list.items[list.items.length - 1] = joinText(list.items[list.items.length - 1], line);
      continue;
    }
    para = para ? joinText(para, line) : line;
  }
  flush();

  if (skippedWords) {
    warnings.unshift(`About ${skippedWords} words before the first section (such as a cover page) were not imported.`);
  }

  // Lessons with neither text nor a video can't be saved.
  for (const s of sections) {
    const empty = s.lessons.filter((l) => !l.videoId && l.blocks.length === 0);
    for (const l of empty) warnings.push(`"${l.title}" in "${s.title}" has no text or video, so it was left out.`);
    s.lessons = s.lessons.filter((l) => l.videoId || l.blocks.length > 0);
  }
  const emptySections = sections.filter((s) => s.lessons.length === 0);
  for (const s of emptySections) warnings.push(`Section "${s.title}" has no lessons, so it was left out.`);

  return { title, sections: sections.filter((s) => s.lessons.length > 0), warnings };
}

/** Text with paragraph breaks, from a .txt or .md upload. */
export function textToLines(text: string): string[] {
  return text.replace(/\r\n?/g, "\n").split("\n");
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Lesson HTML for the editor and the lesson page (sanitised again on save). */
export function lessonHtml(blocks: NoteBlock[]): string {
  return blocks
    .map((b) => {
      if (b.kind === "heading") return `<h3>${escapeHtml(b.text)}</h3>`;
      if (b.kind === "list") {
        const tag = b.ordered ? "ol" : "ul";
        return `<${tag}>${b.items.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</${tag}>`;
      }
      return `<p>${escapeHtml(b.text)}</p>`;
    })
    .join("\n");
}

export function countWords(blocks: NoteBlock[]): number {
  return blocks.reduce((n, b) => {
    const t = b.kind === "list" ? b.items.join(" ") : b.text;
    return n + (t.trim() ? t.trim().split(/\s+/).length : 0);
  }, 0);
}
