"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import { RichTextEditor } from "@/components/rich-text-editor";

import { addLesson, addSection, saveCourseSettings, updateLesson, type FormState } from "./actions";

const initial: FormState = { ok: false, message: null };

const input = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm";
const button =
  "rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60";

function Message({ state }: { state: FormState }) {
  if (!state.message) return null;
  return (
    <p role="status" className={`text-sm ${state.ok ? "text-success" : "text-destructive"}`}>
      {state.message}
    </p>
  );
}

/** Clears a form after a successful submit. */
function useResetOnSuccess(state: FormState) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);
  return ref;
}

export function CourseSettingsForm({
  courseId,
  summary,
  isPublished,
  certificateEnabled,
}: {
  courseId: string;
  summary: string;
  isPublished: boolean;
  certificateEnabled: boolean;
}) {
  const [state, action, pending] = useActionState(saveCourseSettings, initial);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="courseId" value={courseId} />
      <label className="block space-y-1.5 text-sm font-medium">
        <span>Course summary (shown to students)</span>
        <textarea name="summary" defaultValue={summary} rows={3} maxLength={1000} className={input} />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="isPublished" defaultChecked={isPublished} className="h-4 w-4" />
        <span>Published: registered students can see this course and its published lessons</span>
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="certificateEnabled" defaultChecked={certificateEnabled} className="h-4 w-4" />
        <span>Award a certificate when a student completes every lesson and passes every quiz</span>
      </label>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={button}>
          {pending ? "Saving…" : "Save"}
        </button>
        <Message state={state} />
      </div>
    </form>
  );
}

export function AddSectionForm({ courseId }: { courseId: string }) {
  const [state, action, pending] = useActionState(addSection, initial);
  const ref = useResetOnSuccess(state);
  return (
    <form ref={ref} action={action} className="flex flex-wrap items-start gap-2">
      <input type="hidden" name="courseId" value={courseId} />
      <input name="title" placeholder="New section title, e.g. Week 1: Variables" required maxLength={160} className={`${input} flex-1`} />
      <button type="submit" disabled={pending} className={button}>
        {pending ? "Adding…" : "Add section"}
      </button>
      <div className="w-full">
        <Message state={state} />
      </div>
    </form>
  );
}

export function AddLessonForm({ courseId, sectionId }: { courseId: string; sectionId: string }) {
  const [state, action, pending] = useActionState(addLesson, initial);
  const [kind, setKind] = useState<"video" | "article">("video");
  const ref = useResetOnSuccess(state);
  // Remount the editor after a successful add so it starts empty again.
  const [editorKey, setEditorKey] = useState(0);
  useEffect(() => {
    if (state.ok) setEditorKey((k) => k + 1);
  }, [state]);

  return (
    <form ref={ref} action={action} className="space-y-2 rounded-lg border border-dashed p-3">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="sectionId" value={sectionId} />
      <div className="flex gap-4 text-sm">
        {(["video", "article"] as const).map((value) => (
          <label key={value} className="flex items-center gap-1.5">
            <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => setKind(value)} />
            {value === "video" ? "YouTube video" : "Reading"}
          </label>
        ))}
      </div>
      {kind === "video" ? (
        <input name="youtube" placeholder="YouTube link, e.g. https://youtu.be/…" required className={input} />
      ) : null}
      <input
        name="title"
        placeholder={kind === "video" ? "Title (leave blank to use the video's title)" : "Lesson title"}
        required={kind === "article"}
        maxLength={200}
        className={input}
      />
      {kind === "article" ? (
        <RichTextEditor key={editorKey} name="body" courseId={courseId} />
      ) : null}
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={button}>
          {pending ? "Adding…" : "Add lesson"}
        </button>
        <Message state={state} />
      </div>
    </form>
  );
}

export function EditLessonForm({
  courseId,
  lesson,
}: {
  courseId: string;
  lesson: { id: string; kind: string; title: string; youtubeUrl: string; body: string };
}) {
  const [state, action, pending] = useActionState(updateLesson, initial);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="lessonId" value={lesson.id} />
      <label className="block space-y-1.5 text-sm font-medium">
        <span>Title</span>
        <input name="title" defaultValue={lesson.title} required maxLength={200} className={input} />
      </label>
      {lesson.kind === "video" ? (
        <label className="block space-y-1.5 text-sm font-medium">
          <span>YouTube link</span>
          <input name="youtube" defaultValue={lesson.youtubeUrl} required className={input} />
        </label>
      ) : null}
      <div className="space-y-1.5 text-sm font-medium">
        <span>{lesson.kind === "video" ? "Notes under the video (optional)" : "Lesson text"}</span>
        <RichTextEditor name="body" courseId={courseId} initialValue={lesson.body} height={520} />
      </div>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={button}>
          {pending ? "Saving…" : "Save lesson"}
        </button>
        <Message state={state} />
      </div>
    </form>
  );
}
