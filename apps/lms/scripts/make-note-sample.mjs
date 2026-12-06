// Generates public/samples/lecture-note-sample.pdf and the matching .txt
// template: an example lecture note in the format the LMS import reads.
// Run: node scripts/make-note-sample.mjs
import { writeFileSync } from "node:fs";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const VIDEO = "https://www.youtube.com/watch?v=jNQXAC9IVRw";

// [style, text]. Styles: title, section, sub, heading, video, p, bullet, num, note
const NOTE = [
  ["title", "COURSE NOTE: CSC 101 Introduction to Computing"],
  ["note", "Sample lecture note for Maideen LMS. Keep the SECTION, 1.1 and VIDEO: lines; replace everything else with your own content and links."],
  ["section", "SECTION 1: Introduction to Computers"],
  ["video", `VIDEO: ${VIDEO}`],
  ["p", "This section explains what a computer is, the main parts of a computer system and how computers have changed over time. Text placed here, before the first subsection, becomes the section's Introduction lesson."],
  ["sub", "1.1 What is a computer?"],
  ["video", `VIDEO: ${VIDEO}`],
  ["p", "A computer is an electronic device that accepts data as input, processes it according to a set of instructions called a program, stores the results and produces output. Every computer, from a phone to a supercomputer, follows this input-process-output cycle."],
  ["heading", "1.1.1 Characteristics of a computer"],
  ["bullet", "Speed: modern processors carry out billions of instructions every second."],
  ["bullet", "Accuracy: given correct data and instructions, results are correct every time."],
  ["bullet", "Storage: large amounts of data can be kept and found again quickly."],
  ["bullet", "Diligence: a computer does not get tired or lose concentration."],
  ["sub", "1.2 Components of a computer system"],
  ["p", "A computer system has three parts that work together: hardware, software and people (users). Hardware is the physical equipment. Software is the set of programs that tell the hardware what to do."],
  ["num", "1. Input devices, such as the keyboard, mouse and scanner."],
  ["num", "2. The system unit, which holds the processor (CPU) and main memory (RAM)."],
  ["num", "3. Output devices, such as the monitor and printer."],
  ["num", "4. Storage devices, such as hard disks, SSDs and flash drives."],
  ["section", "SECTION 2: Number Systems"],
  ["p", "Computers store all data as numbers. This section introduces the number systems used in computing and how to convert between them."],
  ["sub", "2.1 The binary number system"],
  ["video", `VIDEO: ${VIDEO}`],
  ["p", "Binary is a base-2 number system that uses only the digits 0 and 1. Each digit is called a bit. Eight bits make a byte. Computers use binary because their electronic circuits have two states, on and off."],
  ["sub", "2.2 Converting decimal to binary"],
  ["p", "To convert a decimal number to binary, divide it by 2 repeatedly and record the remainders. Reading the remainders from the last to the first gives the binary number. For example, 13 in decimal is 1101 in binary."],
];

const pdf = await PDFDocument.create();
pdf.setTitle("Maideen LMS sample lecture note");
const regular = await pdf.embedFont(StandardFonts.Helvetica);
const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
const oblique = await pdf.embedFont(StandardFonts.HelveticaOblique);

const W = 595, H = 842, M = 60;
let page = pdf.addPage([W, H]);
let y = H - M;

const STYLE = {
  title: { font: bold, size: 18, before: 0, color: rgb(0.06, 0.09, 0.16) },
  note: { font: oblique, size: 10, before: 10, color: rgb(0.4, 0.4, 0.45) },
  section: { font: bold, size: 15, before: 26, color: rgb(0.06, 0.09, 0.16) },
  sub: { font: bold, size: 12.5, before: 18, color: rgb(0.1, 0.1, 0.1) },
  heading: { font: bold, size: 11, before: 14, color: rgb(0.15, 0.15, 0.15) },
  video: { font: regular, size: 10.5, before: 8, color: rgb(0.1, 0.3, 0.75) },
  p: { font: regular, size: 11, before: 10, color: rgb(0.1, 0.1, 0.1) },
  bullet: { font: regular, size: 11, before: 4, color: rgb(0.1, 0.1, 0.1), indent: 14 },
  num: { font: regular, size: 11, before: 4, color: rgb(0.1, 0.1, 0.1), indent: 14 },
};

function wrap(text, font, size, width) {
  const words = text.split(" ");
  const lines = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(next, size) > width && line) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

let previous = null;
for (const [style, raw] of NOTE) {
  const s = STYLE[style];
  const indent = s.indent ?? 0;
  const text = style === "bullet" ? `• ${raw}` : raw;
  // Lists keep tight spacing; anything else after a list gets paragraph spacing.
  const before = (style === "bullet" || style === "num") && previous === style ? s.before : Math.max(s.before, 10);
  const lines = wrap(text, s.font, s.size, W - 2 * M - indent);
  const lineHeight = s.size * 1.3;
  if (y - before - lines.length * lineHeight < M) {
    page = pdf.addPage([W, H]);
    y = H - M;
  } else y -= before;
  for (const line of lines) {
    y -= lineHeight;
    page.drawText(line, { x: M + indent, y, size: s.size, font: s.font, color: s.color });
  }
  previous = style;
}

writeFileSync(new URL("../public/samples/lecture-note-sample.pdf", import.meta.url), await pdf.save());
writeFileSync(
  new URL("../public/samples/lecture-note-template.txt", import.meta.url),
  NOTE.map(([style, t], i) => {
    const line = style === "bullet" ? `• ${t}` : t;
    // Items of one list on consecutive lines; a blank line between everything else.
    const sameList = i > 0 && (style === "bullet" || style === "num") && NOTE[i - 1][0] === style;
    return (i === 0 ? "" : sameList ? "\n" : "\n\n") + line;
  }).join("") + "\n"
);
console.log("wrote sample PDF and template");
