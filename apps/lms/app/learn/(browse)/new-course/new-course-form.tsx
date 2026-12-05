"use client";

import { useActionState } from "react";

import { createCourseAction, type NewCourseState } from "./actions";

const initial: NewCourseState = { message: null };
const input = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm";
const label = "block space-y-1.5 text-sm font-medium";

export function NewCourseForm({
  lecturers,
}: {
  /** Shown to institution admins only; individual lecturers teach their own courses. */
  lecturers: { id: string; name: string; staffNumber: string | null }[] | null;
}) {
  const [state, action, pending] = useActionState(createCourseAction, initial);
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
        <label className={label}>
          <span>Course code</span>
          <input name="code" required minLength={2} maxLength={20} placeholder="CSC101" className={`${input} uppercase`} />
        </label>
        <label className={label}>
          <span>Course title</span>
          <input name="title" required minLength={2} maxLength={200} placeholder="Introduction to Programming" className={input} />
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>
          <span>Credit units</span>
          <input name="credit_units" type="number" min={1} max={12} defaultValue={3} required className={input} />
        </label>
        <label className={label}>
          <span>Level (optional)</span>
          <input name="level" maxLength={20} placeholder="100" className={input} />
        </label>
      </div>
      <label className={label}>
        <span>Description (optional)</span>
        <textarea name="description" rows={3} maxLength={2000} className={input} />
      </label>
      {lecturers ? (
        <label className={label}>
          <span>Lecturer (optional)</span>
          <select name="lecturer_id" defaultValue="" className={input}>
            <option value="">Assign later in MaideenAttendee</option>
            {lecturers.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
                {l.staffNumber ? ` · ${l.staffNumber}` : ""}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {state.message ? (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-60"
      >
        {pending ? "Creating…" : "Create course"}
      </button>
    </form>
  );
}
