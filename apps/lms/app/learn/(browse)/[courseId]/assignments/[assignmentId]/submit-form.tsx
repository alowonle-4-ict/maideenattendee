"use client";

import { Paperclip, Upload, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { ACCEPT, ALLOWED_LABEL, ASSIGNMENT_BUCKET, FILE_TYPES, checkFile, extensionOf, formatBytes } from "@/lib/assignment-files";
import { createClient } from "@/lib/supabase/client";

import { prepareUploads, submitAssignment } from "./actions";

export function SubmitForm({
  courseId,
  assignmentId,
  maxFiles,
  resubmit,
  defaultComment,
}: {
  courseId: string;
  assignmentId: string;
  maxFiles: number;
  resubmit: boolean;
  defaultComment: string;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [comment, setComment] = useState(defaultComment);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const add = (list: FileList | null) => {
    if (!list) return;
    const next = [...files];
    for (const f of Array.from(list)) {
      if (!next.some((x) => x.name === f.name && x.size === f.size)) next.push(f);
    }
    setFiles(next.slice(0, maxFiles));
    setStatus(next.length > maxFiles ? { ok: false, message: `You can attach at most ${maxFiles} file${maxFiles === 1 ? "" : "s"}.` } : null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const submit = async () => {
    setStatus(null);
    if (!files.length) return setStatus({ ok: false, message: "Choose at least one file." });
    for (const f of files) {
      const problem = checkFile(f);
      if (problem) return setStatus({ ok: false, message: problem });
    }
    try {
      setBusy("Preparing…");
      const prepared = await prepareUploads(courseId, assignmentId, files.map((f) => ({ name: f.name, size: f.size })));
      if (!prepared.ok) return setStatus(prepared);

      const storage = createClient().storage.from(ASSIGNMENT_BUCKET);
      for (const [i, f] of files.entries()) {
        setBusy(`Uploading ${i + 1} of ${files.length}…`);
        const { path, token } = prepared.uploads[i];
        const { error } = await storage.uploadToSignedUrl(path, token, f, { contentType: FILE_TYPES[extensionOf(f.name)] });
        if (error) return setStatus({ ok: false, message: `"${f.name}" didn't upload. Check your connection and try again.` });
      }

      setBusy("Saving…");
      const result = await submitAssignment(
        courseId,
        assignmentId,
        comment,
        files.map((f, i) => ({ path: prepared.uploads[i].path, name: f.name }))
      );
      setStatus(result);
      if (result.ok) {
        setFiles([]);
        router.refresh();
      }
    } catch {
      setStatus({ ok: false, message: "Something went wrong. Check your connection and try again." });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <input
          ref={inputRef}
          id="assignment-files"
          type="file"
          multiple={maxFiles > 1}
          accept={ACCEPT}
          onChange={(e) => add(e.target.files)}
          className="sr-only"
        />
        <label
          htmlFor="assignment-files"
          className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed p-6 text-center text-sm hover:bg-muted/40"
        >
          <Paperclip className="h-6 w-6 text-muted-foreground" aria-hidden />
          <span className="font-semibold">Choose file{maxFiles > 1 ? "s" : ""}</span>
          <span className="text-xs text-muted-foreground">
            Up to {maxFiles} file{maxFiles === 1 ? "" : "s"}, 10 MB each · {ALLOWED_LABEL}
          </span>
        </label>
        {files.length ? (
          <ul className="divide-y rounded-lg border">
            {files.map((f, i) => (
              <li key={`${f.name}-${f.size}`} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="flex-1 truncate">{f.name}</span>
                <span className="text-xs text-muted-foreground">{formatBytes(f.size)}</span>
                <button
                  type="button"
                  onClick={() => setFiles(files.filter((_, j) => j !== i))}
                  aria-label={`Remove ${f.name}`}
                  disabled={!!busy}
                  className="rounded p-1 hover:bg-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <label className="block space-y-1.5 text-sm font-medium">
        <span>Comment for your lecturer (optional)</span>
        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          rows={3}
          maxLength={5000}
          className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={submit}
          disabled={!!busy || files.length === 0}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60"
        >
          <Upload className="h-4 w-4" aria-hidden /> {busy ?? (resubmit ? "Resubmit" : "Submit")}
        </button>
        {resubmit ? <span className="text-xs text-muted-foreground">Resubmitting replaces all your earlier files.</span> : null}
      </div>
      {status ? (
        <p role={status.ok ? "status" : "alert"} className={`text-sm ${status.ok ? "text-success" : "text-destructive"}`}>
          {status.message}
        </p>
      ) : null}
    </div>
  );
}
