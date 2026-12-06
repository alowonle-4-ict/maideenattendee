"use client";

import { useActionState } from "react";

import { RichTextEditor } from "@/components/rich-text-editor";

import { createAssignment, gradeSubmission, saveAssignment, type FormState } from "./actions";

const initial: FormState = { ok: false, message: null };
const input = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm";
const button = "rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60";

function Message({ state }: { state: FormState }) {
  if (!state.message) return null;
  return (
    <p role="status" className={`text-sm ${state.ok ? "text-success" : "text-destructive"}`}>
      {state.message}
    </p>
  );
}

export function CreateAssignmentForm({ courseId }: { courseId: string }) {
  const [state, action, pending] = useActionState(createAssignment, initial);
  return (
    <form action={action} className="flex flex-wrap items-start gap-3">
      <input type="hidden" name="courseId" value={courseId} />
      <input name="title" required maxLength={200} placeholder="Assignment title, e.g. Essay 1: Sorting algorithms" aria-label="Assignment title" className={`${input} min-w-0 flex-1`} />
      <button type="submit" disabled={pending} className={button}>
        {pending ? "Creating…" : "Create assignment"}
      </button>
      <div className="w-full">
        <Message state={state} />
      </div>
    </form>
  );
}

export function AssignmentSettingsForm({
  courseId,
  assignmentId,
  values,
}: {
  courseId: string;
  assignmentId: string;
  values: {
    title: string;
    instructions: string;
    maxPoints: string;
    dueAt: string;
    allowLate: boolean;
    maxFiles: string;
    isPublished: boolean;
  };
}) {
  const [state, action, pending] = useActionState(saveAssignment, initial);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="assignmentId" value={assignmentId} />
      <label className="block space-y-1.5 text-sm font-medium">
        <span>Title</span>
        <input name="title" required maxLength={200} defaultValue={values.title} className={input} />
      </label>
      <div className="space-y-1.5 text-sm font-medium">
        <span>Instructions</span>
        <RichTextEditor name="instructions" courseId={courseId} initialValue={values.instructions} height={360} />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="space-y-1.5 text-sm font-medium">
          <span>Marks</span>
          <input type="number" name="maxPoints" min={1} max={1000} step="0.5" required defaultValue={values.maxPoints} className={input} />
        </label>
        <label className="space-y-1.5 text-sm font-medium">
          <span>Due (West Africa Time)</span>
          <input type="datetime-local" name="dueAt" defaultValue={values.dueAt} className={input} />
        </label>
        <label className="space-y-1.5 text-sm font-medium">
          <span>Files per student</span>
          <input type="number" name="maxFiles" min={1} max={10} required defaultValue={values.maxFiles} className={input} />
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="allowLate" defaultChecked={values.allowLate} className="h-4 w-4" />
        <span>Accept late submissions (they&apos;re marked as late)</span>
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="isPublished" defaultChecked={values.isPublished} className="h-4 w-4" />
        <span>Published: enrolled students can see and submit it</span>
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

export function GradeForm({
  courseId,
  assignmentId,
  submissionId,
  maxPoints,
  score,
  feedback,
}: {
  courseId: string;
  assignmentId: string;
  submissionId: string;
  maxPoints: number;
  score: number | null;
  feedback: string;
}) {
  const [state, action, pending] = useActionState(gradeSubmission, initial);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="assignmentId" value={assignmentId} />
      <input type="hidden" name="submissionId" value={submissionId} />
      <label className="flex items-center gap-2 text-sm font-medium">
        <span>Mark</span>
        <input type="number" name="score" min={0} max={maxPoints} step="0.25" defaultValue={score ?? ""} className={`${input} w-28`} />
        <span className="text-muted-foreground">/ {maxPoints}</span>
      </label>
      <label className="block space-y-1.5 text-sm font-medium">
        <span>Feedback to the student</span>
        <textarea name="feedback" rows={5} maxLength={10000} defaultValue={feedback} className={input} />
      </label>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={button}>
          {pending ? "Saving…" : score === null ? "Save mark" : "Update mark"}
        </button>
        <Message state={state} />
      </div>
    </form>
  );
}
