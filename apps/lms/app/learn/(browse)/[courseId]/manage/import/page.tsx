import { Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { loadCourse } from "@/lib/courses";

import { NoteImport } from "./import-form";

export const metadata: Metadata = { title: "Import lecture note" };
// Reading a long PDF can take a few seconds.
export const maxDuration = 60;

type Params = { params: Promise<{ courseId: string }> };

const FORMAT = `COURSE NOTE: CSC 101 Introduction to Computing

SECTION 1: Introduction to Computers
VIDEO: https://youtu.be/your-video-id
Text here becomes the section's Introduction lesson.

1.1 What is a computer?
VIDEO: https://www.youtube.com/watch?v=your-video-id
Paragraphs of your note…

1.1.1 Characteristics of a computer
• Speed …
• Accuracy …

1.2 Components of a computer system
Paragraphs of your note…

SECTION 2: Number Systems
2.1 The binary number system
…`;

export default async function ImportNotePage({ params }: Params) {
  const { courseId } = await params;
  const { course, canManage } = await loadCourse(courseId);
  if (!canManage) notFound();

  return (
    <main className="container max-w-3xl space-y-8 py-10">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}/manage`} className="text-sm text-muted-foreground hover:underline">
          ← Back to manage {course.code}
        </Link>
        <h1 className="font-display text-3xl font-bold">Import lecture note</h1>
        <p className="text-muted-foreground">
          Upload your complete note as a PDF. Each section becomes a course section, each subsection a lesson, and a
          YouTube link under a section or subsection is played in that lesson.
        </p>
      </div>

      <section className="space-y-3 rounded-xl border bg-muted/30 p-5" aria-labelledby="format-heading">
        <h2 id="format-heading" className="font-semibold">
          How to format the note
        </h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>
            Start each section on its own line with <code className="rounded bg-muted px-1">SECTION 1: Title</code>{" "}
            (MODULE, CHAPTER, UNIT, WEEK or TOPIC also work).
          </li>
          <li>
            Start each subsection with its number: <code className="rounded bg-muted px-1">1.1 Title</code>. Each one
            becomes a lesson. <code className="rounded bg-muted px-1">1.1.1 Title</code> becomes a heading inside the lesson.
          </li>
          <li>
            Put a video on its own line under the section or subsection it belongs to:{" "}
            <code className="rounded bg-muted px-1">VIDEO: https://youtu.be/…</code>. One video per lesson.
          </li>
          <li>Text before the first subsection of a section becomes that section&apos;s Introduction lesson.</li>
          <li>Bulleted and numbered lists are kept. Images and tables in the PDF aren&apos;t imported; add them in the lesson editor.</li>
          <li>Write the note in Word or Google Docs and save or download it as PDF. Scanned notes can&apos;t be read.</li>
        </ul>
        <pre className="overflow-x-auto rounded-lg border bg-background p-3 text-xs leading-relaxed">{FORMAT}</pre>
        <div className="flex flex-wrap gap-3 text-sm font-medium">
          <a href="/samples/lecture-note-sample.pdf" download className="inline-flex items-center gap-1.5 text-primary hover:underline">
            <Download className="h-4 w-4" aria-hidden /> Sample note (PDF)
          </a>
          <a href="/samples/lecture-note-template.txt" download className="inline-flex items-center gap-1.5 text-primary hover:underline">
            <Download className="h-4 w-4" aria-hidden /> Template to copy into Word (.txt)
          </a>
        </div>
      </section>

      <NoteImport courseId={course.id} />
    </main>
  );
}
