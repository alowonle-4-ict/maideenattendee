"use client";

import { Download, Paperclip, Trash2, Upload, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { FILE_TYPES, extensionOf, formatBytes } from "@/lib/assignment-files";
import {
  MAX_RESOURCES_PER_LESSON,
  RESOURCE_ACCEPT,
  RESOURCE_BUCKET,
  RESOURCE_TYPES_LABEL,
  checkResource,
  resourceKind,
  roomFor,
} from "@/lib/lesson-resources";
import { createClient } from "@/lib/supabase/client";

import { deleteResource, prepareResourceUploads, saveResources } from "./resource-actions";

export type Resource = { id: string; file_name: string; size_bytes: number };

export function LessonResourcesEditor({ courseId, lessonId, resources }: { courseId: string; lessonId: string; resources: Resource[] }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const left = MAX_RESOURCES_PER_LESSON - resources.length;

  const add = (list: FileList | null) => {
    if (!list) return;
    const next = [...files];
    for (const f of Array.from(list)) {
      if (!next.some((x) => x.name === f.name && x.size === f.size)) next.push(f);
    }
    setFiles(next.slice(0, Math.max(0, left)));
    setStatus(next.length > left ? { ok: false, message: roomFor(resources.length, next.length) ?? "" } : null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const upload = async () => {
    setStatus(null);
    const room = roomFor(resources.length, files.length);
    if (room) return setStatus({ ok: false, message: room });
    for (const f of files) {
      const problem = checkResource(f);
      if (problem) return setStatus({ ok: false, message: problem });
    }
    try {
      setBusy("Preparing…");
      const prepared = await prepareResourceUploads(courseId, lessonId, files.map((f) => ({ name: f.name, size: f.size })));
      if (!prepared.ok) return setStatus(prepared);
      const storage = createClient().storage.from(RESOURCE_BUCKET);
      for (const [i, f] of files.entries()) {
        setBusy(`Uploading ${i + 1} of ${files.length}…`);
        const { path, token } = prepared.uploads[i];
        const { error } = await storage.uploadToSignedUrl(path, token, f, { contentType: FILE_TYPES[extensionOf(f.name)] });
        if (error) return setStatus({ ok: false, message: `"${f.name}" didn't upload. Check your connection and try again.` });
      }
      setBusy("Saving…");
      const result = await saveResources(
        courseId,
        lessonId,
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
      {resources.length ? (
        <ul className="divide-y rounded-lg border">
          {resources.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate font-medium">{r.file_name}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {resourceKind(r.file_name)} · {formatBytes(r.size_bytes)}
              </span>
              <a
                href={`/learn/${courseId}/lessons/${lessonId}/resources/${r.id}`}
                className="rounded p-1 hover:bg-muted"
                aria-label={`Download ${r.file_name}`}
              >
                <Download className="h-4 w-4" />
              </a>
              <form
                action={deleteResource}
                onSubmit={(e) => {
                  if (!window.confirm(`Remove "${r.file_name}" from this lesson? Students will no longer be able to download it.`)) e.preventDefault();
                }}
              >
                <input type="hidden" name="courseId" value={courseId} />
                <input type="hidden" name="lessonId" value={lessonId} />
                <input type="hidden" name="resourceId" value={r.id} />
                <button type="submit" className="rounded p-1 text-destructive hover:bg-muted" aria-label={`Remove ${r.file_name}`}>
                  <Trash2 className="h-4 w-4" />
                </button>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No files yet. Add slides, handouts or worksheets for students to download.</p>
      )}

      {left > 0 ? (
        <div className="space-y-3">
          <input
            ref={inputRef}
            id="lesson-resource-files"
            type="file"
            multiple
            accept={RESOURCE_ACCEPT}
            onChange={(e) => add(e.target.files)}
            className="sr-only"
          />
          <label
            htmlFor="lesson-resource-files"
            className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed p-5 text-center text-sm hover:bg-muted/40"
          >
            <Paperclip className="h-6 w-6 text-muted-foreground" aria-hidden />
            <span className="font-semibold">Choose files</span>
            <span className="text-xs text-muted-foreground">
              Up to {left} more, 20 MB each · {RESOURCE_TYPES_LABEL}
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
          <button
            type="button"
            onClick={upload}
            disabled={!!busy || files.length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60"
          >
            <Upload className="h-4 w-4" aria-hidden /> {busy ?? "Upload"}
          </button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">This lesson has the maximum of {MAX_RESOURCES_PER_LESSON} files. Remove one to add another.</p>
      )}

      {status ? (
        <p role={status.ok ? "status" : "alert"} className={`text-sm ${status.ok ? "text-success" : "text-destructive"}`}>
          {status.message}
        </p>
      ) : null}
    </div>
  );
}
