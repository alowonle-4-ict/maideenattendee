// Pure certificate rules (tested in certificate-utils.test.ts).

import { randomInt } from "node:crypto";

export type QuizResult = {
  quizId: string;
  title: string;
  passMark: number | null;
  /** Best marked attempt as a percentage, or null if none is marked yet. */
  bestPercent: number | null;
};

export type CertificateProgress = {
  lessonsDone: number;
  lessonsTotal: number;
  quizzesPassed: number;
  quizzesTotal: number;
  eligible: boolean;
  /** Plain-language list of what's still needed. */
  missing: string[];
};

/**
 * A student earns the certificate when every published lesson is complete
 * and every published quiz has a marked attempt that meets its pass mark
 * (any marked attempt counts when a quiz has no pass mark). A course with
 * nothing in it never qualifies.
 */
export function certificateProgress(lessonIds: string[], completedLessonIds: Set<string>, quizzes: QuizResult[]): CertificateProgress {
  const lessonsDone = lessonIds.filter((id) => completedLessonIds.has(id)).length;
  const passed = quizzes.filter((q) => q.bestPercent !== null && (q.passMark === null || q.bestPercent >= q.passMark));
  const missing: string[] = [];
  if (lessonsDone < lessonIds.length) {
    const left = lessonIds.length - lessonsDone;
    missing.push(`Complete ${left} more lesson${left === 1 ? "" : "s"}`);
  }
  for (const q of quizzes) {
    if (passed.includes(q)) continue;
    missing.push(
      q.bestPercent === null
        ? `Get a marked attempt on "${q.title}"`
        : `Reach the pass mark (${q.passMark}%) on "${q.title}"`
    );
  }
  const hasContent = lessonIds.length + quizzes.length > 0;
  return {
    lessonsDone,
    lessonsTotal: lessonIds.length,
    quizzesPassed: passed.length,
    quizzesTotal: quizzes.length,
    eligible: hasContent && missing.length === 0,
    missing: hasContent ? missing : ["This course has no lessons or quizzes yet"],
  };
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I, easier to read aloud

/** A 12-character verification code, e.g. "K7Q2M9XR4TBD". */
export function certificateCode(pick: (max: number) => number = (max) => randomInt(max)): string {
  let code = "";
  for (let i = 0; i < 12; i++) code += ALPHABET[pick(ALPHABET.length)];
  return code;
}

/** "K7Q2-M9XR-4TBD" for printing. */
export function formatCode(code: string) {
  return code.match(/.{1,4}/g)?.join("-") ?? code;
}

/**
 * Text safe for the PDF's built-in fonts (Windows-1252 only). Letters with
 * dots or accents outside that set, common in Yoruba and Igbo names
 * (ẹ, ọ, ṣ, ń), keep their base letter; anything else becomes "?".
 */
export function pdfSafeText(text: string): string {
  const WIN_ANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
  return Array.from(text.normalize("NFC"))
    .map((ch) => {
      const code = ch.codePointAt(0)!;
      // A leftover combining mark (e.g. the tone mark on "ọ̀") is dropped.
      if (/^\p{M}$/u.test(ch)) return "";
      if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || WIN_ANSI_EXTRA.includes(ch)) return ch;
      const base = ch.normalize("NFD").replace(/[̀-ͯ]/g, "");
      return base && Array.from(base).every((b) => b.codePointAt(0)! <= 0xff) ? base : "?";
    })
    .join("");
}
