"use client";

import { Send } from "lucide-react";
import { useActionState, useMemo, useState } from "react";

import { sendMessage, type SendState } from "./actions";

const initial: SendState = { ok: false, message: null };
const field =
  "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15";

export type Student = { id: string; name: string; matric: string | null; progress: number };

export function ComposeForm({
  courseId,
  students,
  preselected,
  emailed = false,
}: {
  courseId: string;
  students: Student[];
  preselected: string[];
  emailed?: boolean;
}) {
  const [state, action, pending] = useActionState(sendMessage, initial);
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(preselected.filter((id) => students.some((s) => s.id === id))));
  const [filter, setFilter] = useState("");

  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return f ? students.filter((s) => s.name.toLowerCase().includes(f) || (s.matric ?? "").toLowerCase().includes(f)) : students;
  }, [filter, students]);

  const toggle = (id: string) =>
    setChosen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const addMany = (ids: string[]) =>
    setChosen((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.add(id);
      return next;
    });

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="courseId" value={courseId} />
      {[...chosen].map((id) => (
        <input key={id} type="hidden" name="students" value={id} />
      ))}

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">
          To <span className="font-normal text-muted-foreground">({chosen.size} of {students.length} selected)</span>
        </legend>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find by name or matric number" aria-label="Find students" className={`${field} max-w-xs`} />
          <button type="button" onClick={() => addMany(shown.map((s) => s.id))} className="rounded-md border px-3 py-1.5 font-medium hover:bg-muted">
            Select {filter ? "shown" : "all"}
          </button>
          <button type="button" onClick={() => addMany(students.filter((s) => s.progress < 50).map((s) => s.id))} className="rounded-md border px-3 py-1.5 font-medium hover:bg-muted">
            Add everyone under 50%
          </button>
          <button type="button" onClick={() => setChosen(new Set())} className="rounded-md px-3 py-1.5 text-muted-foreground hover:text-foreground">
            Clear
          </button>
        </div>
        <ul className="max-h-72 divide-y overflow-y-auto rounded-lg border">
          {shown.map((s) => (
            <li key={s.id}>
              <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-muted/50">
                <input type="checkbox" checked={chosen.has(s.id)} onChange={() => toggle(s.id)} className="h-4 w-4" />
                <span className="flex-1">
                  {s.name}
                  {s.matric ? <span className="text-muted-foreground"> · {s.matric}</span> : null}
                </span>
                <span className="text-xs tabular-nums text-muted-foreground">{s.progress}% done</span>
              </label>
            </li>
          ))}
          {shown.length === 0 ? <li className="px-3 py-3 text-sm text-muted-foreground">No students match.</li> : null}
        </ul>
      </fieldset>

      <label className="block space-y-1.5 text-sm font-medium">
        <span>Subject</span>
        <input name="subject" required maxLength={200} placeholder="e.g. Catching up on Week 3" className={field} />
      </label>
      <label className="block space-y-1.5 text-sm font-medium">
        <span>Message</span>
        <textarea name="body" required rows={8} maxLength={10000} className={field} />
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending || chosen.size === 0}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-60"
        >
          <Send className="h-4 w-4" aria-hidden /> {pending ? "Sending…" : `Send to ${chosen.size} student${chosen.size === 1 ? "" : "s"}`}
        </button>
        <span className="text-xs text-muted-foreground">Each student gets a private copy; they can&apos;t see who else received it.{emailed ? " They're also emailed (unless they've turned that off)." : ""}</span>
      </div>
      {state.message ? (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
