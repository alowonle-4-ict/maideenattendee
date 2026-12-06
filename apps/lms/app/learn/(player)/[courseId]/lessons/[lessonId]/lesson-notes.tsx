"use client";

import { Clock, NotebookPen, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";

import { formatVideoTime, videoClock } from "@/lib/video-clock";

import { addNote, deleteNote, updateNote, type NoteState } from "./notes-actions";

export type Note = { id: string; body: string; video_seconds: number | null; created_at: string };

const initial: NoteState = { ok: false, message: null };
const field =
  "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15";

/** The Notes tab of a lesson: private notes, optionally tied to a point in the video. */
export function LessonNotes({ courseId, lessonId, hasVideo, notes }: { courseId: string; lessonId: string; hasVideo: boolean; notes: Note[] }) {
  const [state, action, pending] = useActionState(addNote, initial);
  const [atTime, setAtTime] = useState(hasVideo);
  const [now, setNow] = useState<number | null>(null);
  const secondsInput = useRef<HTMLInputElement>(null);

  // Show the video's current time next to the "link to video" box.
  useEffect(() => {
    if (!hasVideo) return;
    const tick = setInterval(() => setNow(videoClock.now()), 1000);
    return () => clearInterval(tick);
  }, [hasVideo]);

  return (
    <section className="space-y-5" aria-label="My notes">
      <form
        action={action}
        onSubmit={() => {
          // Read the time as the note is saved, not when typing started.
          if (secondsInput.current) secondsInput.current.value = hasVideo && atTime ? String(videoClock.now() ?? "") : "";
        }}
        className="space-y-3 rounded-xl border bg-card p-4"
      >
        <input type="hidden" name="courseId" value={courseId} />
        <input type="hidden" name="lessonId" value={lessonId} />
        <input ref={secondsInput} type="hidden" name="videoSeconds" defaultValue="" />
        <label className="block space-y-1.5 text-sm font-medium">
          <span className="flex items-center gap-1.5">
            <NotebookPen className="h-4 w-4" aria-hidden /> New note
          </span>
          <textarea key={state.saved ?? 0} name="body" required rows={3} maxLength={5000} placeholder="Only you can see your notes." className={field} />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {hasVideo ? (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={atTime} onChange={(e) => setAtTime(e.target.checked)} className="h-4 w-4" />
              <span>Link to the video{now !== null ? ` at ${formatVideoTime(now)}` : ""}</span>
            </label>
          ) : (
            <span />
          )}
          <button type="submit" disabled={pending} className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-60">
            {pending ? "Saving…" : "Save note"}
          </button>
        </div>
        {state.message && !state.ok ? (
          <p role="alert" className="text-sm text-destructive">
            {state.message}
          </p>
        ) : null}
      </form>

      {notes.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No notes on this lesson yet.</p>
      ) : (
        <ul className="space-y-3">
          {notes.map((n) => (
            <NoteItem key={n.id} note={n} courseId={courseId} lessonId={lessonId} />
          ))}
        </ul>
      )}
      <Link href={`/learn/${courseId}/notes`} className="inline-block text-sm font-semibold text-primary hover:underline">
        All my notes for this course →
      </Link>
    </section>
  );
}

function NoteItem({ note, courseId, lessonId }: { note: Note; courseId: string; lessonId: string }) {
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState(updateNote, initial);

  useEffect(() => {
    if (state.ok) setEditing(false);
  }, [state]);

  const ids = (
    <>
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="lessonId" value={lessonId} />
      <input type="hidden" name="noteId" value={note.id} />
    </>
  );

  return (
    <li className="space-y-2 rounded-lg border bg-card p-3">
      <div className="flex items-center gap-2">
        {note.video_seconds !== null ? (
          <button
            type="button"
            onClick={() => {
              if (videoClock.seek(note.video_seconds!)) window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary hover:bg-primary/20"
            title="Jump to this point in the video"
          >
            <Clock className="h-3 w-3" aria-hidden /> {formatVideoTime(note.video_seconds)}
          </button>
        ) : null}
        <span className="flex-1 text-xs text-muted-foreground">
          {new Date(note.created_at).toLocaleDateString("en-NG", { day: "numeric", month: "short", timeZone: "Africa/Lagos" })}
        </span>
        <button type="button" onClick={() => setEditing((v) => !v)} className="rounded p-1 text-muted-foreground hover:bg-muted" aria-label="Edit note">
          <Pencil className="h-3.5 w-3.5" aria-hidden />
        </button>
        <form action={deleteNote}>
          {ids}
          <button
            type="submit"
            onClick={(e) => {
              if (!window.confirm("Delete this note?")) e.preventDefault();
            }}
            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
            aria-label="Delete note"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
          </button>
        </form>
      </div>
      {editing ? (
        <form action={action} className="space-y-2">
          {ids}
          <textarea name="body" required rows={3} maxLength={5000} defaultValue={note.body} className={field} aria-label="Edit note" />
          {state.message && !state.ok ? <p className="text-sm text-destructive">{state.message}</p> : null}
          <div className="flex gap-2">
            <button type="submit" disabled={pending} className="rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground disabled:opacity-60">
              {pending ? "Saving…" : "Save"}
            </button>
            <button type="button" onClick={() => setEditing(false)} className="rounded-lg px-3 py-1.5 text-xs hover:bg-muted">
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <p className="whitespace-pre-wrap text-sm leading-relaxed">{note.body}</p>
      )}
    </li>
  );
}
