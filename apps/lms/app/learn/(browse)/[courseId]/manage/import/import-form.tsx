"use client";

import { AlertTriangle, CheckCircle2, FileText, PlayCircle, Upload } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";

import { MAX_NOTE_BYTES, countWords, type NoteOutline } from "@/lib/note-outline";

import { importNote, previewNote, type ImportState, type PreviewState } from "./actions";

const button =
  "inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60";

export function NoteImport({ courseId }: { courseId: string }) {
  const [preview, previewAction, previewing] = useActionState<PreviewState, FormData>(previewNote, { ok: false, message: null });
  const [result, importAction, importing] = useActionState<ImportState, FormData>(importNote, { ok: false, message: null });
  const [tooBig, setTooBig] = useState(false);

  if (result.ok) {
    return (
      <div role="status" className="space-y-3 rounded-xl border border-success/40 bg-success/5 p-5">
        <p className="flex items-center gap-2 font-semibold text-success">
          <CheckCircle2 className="h-5 w-5" aria-hidden /> Imported {result.sections} section{result.sections === 1 ? "" : "s"} and{" "}
          {result.lessons} lesson{result.lessons === 1 ? "" : "s"}.
        </p>
        <p className="text-sm text-muted-foreground">
          Check them on the Manage page. You can edit any lesson there, and publish each one when it&apos;s ready.
        </p>
        <Link href={`/learn/${courseId}/manage`} className={button}>
          Go to Manage
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <form action={previewAction} className="space-y-3 rounded-xl border bg-card p-5">
        <input type="hidden" name="courseId" value={courseId} />
        <label className="block space-y-1.5 text-sm font-medium">
          <span>Lecture note (PDF or Word .docx, up to 4 MB)</span>
          <input
            type="file"
            name="file"
            required
            accept="application/pdf,.pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.txt,.md,text/plain"
            onChange={(e) => setTooBig((e.target.files?.[0]?.size ?? 0) > MAX_NOTE_BYTES)}
            className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-2 file:font-medium"
          />
        </label>
        {tooBig ? <p className="text-sm text-destructive">That file is larger than 4 MB.</p> : null}
        <button type="submit" disabled={previewing || tooBig} className={button}>
          <Upload className="h-4 w-4" aria-hidden /> {previewing ? "Reading the note…" : "Upload and preview"}
        </button>
        {!preview.ok && preview.message ? (
          <p role="alert" className="text-sm text-destructive">
            {preview.message}
          </p>
        ) : null}
      </form>

      {preview.ok ? <Preview courseId={courseId} fileName={preview.fileName} outline={preview.outline} action={importAction} pending={importing} error={result.message} /> : null}
    </div>
  );
}

function Preview({
  courseId,
  fileName,
  outline,
  action,
  pending,
  error,
}: {
  courseId: string;
  fileName: string;
  outline: NoteOutline;
  action: (formData: FormData) => void;
  pending: boolean;
  error: string | null;
}) {
  const lessons = outline.sections.reduce((n, s) => n + s.lessons.length, 0);
  const videos = outline.sections.reduce((n, s) => n + s.lessons.filter((l) => l.videoId).length, 0);
  // Only what the import needs goes back to the server.
  const payload = JSON.stringify({
    sections: outline.sections.map((s) => ({
      title: s.title,
      lessons: s.lessons.map((l) => ({ title: l.title, videoId: l.videoId, blocks: l.blocks })),
    })),
  });

  return (
    <section className="space-y-4" aria-labelledby="preview-heading">
      <div>
        <h2 id="preview-heading" className="text-lg font-semibold">
          Preview of {fileName}
        </h2>
        <p className="text-sm text-muted-foreground">
          {outline.title ? `${outline.title} · ` : ""}
          {outline.sections.length} section{outline.sections.length === 1 ? "" : "s"}, {lessons} lesson{lessons === 1 ? "" : "s"}, {videos} with video
        </p>
      </div>

      {outline.warnings.length ? (
        <div className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4" aria-hidden /> Check these before importing
          </p>
          <ul className="list-disc space-y-0.5 pl-6">
            {outline.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <ol className="space-y-3">
        {outline.sections.map((s, i) => (
          <li key={i} className="rounded-xl border bg-card">
            <p className="border-b px-4 py-3 font-semibold">
              Section {i + 1}: {s.title}
            </p>
            <ul className="divide-y">
              {s.lessons.map((l, j) => (
                <li key={j} className="flex items-start gap-3 px-4 py-2.5 text-sm">
                  {l.videoId ? (
                    <PlayCircle className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-label="Video lesson" />
                  ) : (
                    <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-label="Reading" />
                  )}
                  <div className="min-w-0">
                    <p className="font-medium">{l.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {l.videoId ? "Video + " : ""}
                      {countWords(l.blocks)} words
                      {l.blocks.filter((b) => b.kind === "heading").length
                        ? ` · ${l.blocks.filter((b) => b.kind === "heading").length} heading(s)`
                        : ""}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>

      <form action={action} className="space-y-3 rounded-xl border bg-card p-5">
        <input type="hidden" name="courseId" value={courseId} />
        <input type="hidden" name="outline" value={payload} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="publish" className="h-4 w-4" />
          <span>Publish the lessons now (otherwise they&apos;re added as drafts for you to check first)</span>
        </label>
        <button type="submit" disabled={pending} className={button}>
          {pending ? "Importing…" : `Import ${outline.sections.length} sections and ${lessons} lessons`}
        </button>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <p className="text-xs text-muted-foreground">Sections are added after the ones already in this course.</p>
      </form>
    </section>
  );
}
