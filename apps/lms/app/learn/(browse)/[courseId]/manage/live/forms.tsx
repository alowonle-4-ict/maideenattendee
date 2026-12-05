"use client";

import { useActionState, useEffect, useRef } from "react";

import { saveRecording, scheduleLiveClass, type FormState } from "./actions";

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

export function ScheduleLiveForm({ courseId }: { courseId: string }) {
  const [state, action, pending] = useActionState(scheduleLiveClass, initial);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);

  const label = "block space-y-1.5 text-sm font-medium";
  return (
    <form ref={ref} action={action} className="space-y-4">
      <input type="hidden" name="courseId" value={courseId} />
      <label className={label}>
        <span>Title</span>
        <input name="title" required maxLength={200} placeholder="Week 3 live session" className={input} />
      </label>
      <label className={label}>
        <span>Zoom or Google Meet link</span>
        <input
          name="link"
          type="url"
          required
          placeholder="https://us02web.zoom.us/j/… or https://meet.google.com/abc-defg-hij"
          className={input}
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>
          <span>Starts (Lagos time)</span>
          <input name="startsAt" type="datetime-local" required className={input} />
        </label>
        <label className={label}>
          <span>Length (minutes)</span>
          <input name="duration" type="number" min={5} max={600} defaultValue={60} required className={input} />
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={button}>
          {pending ? "Scheduling…" : "Schedule class"}
        </button>
        <Message state={state} />
      </div>
    </form>
  );
}

export function RecordingForm({ courseId, liveId, current }: { courseId: string; liveId: string; current: string }) {
  const [state, action, pending] = useActionState(saveRecording, initial);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="liveId" value={liveId} />
      <input
        name="recording"
        defaultValue={current}
        placeholder="YouTube link to the recording (optional)"
        className={`${input} min-w-0 flex-1`}
      />
      <button type="submit" disabled={pending} className="rounded-lg border px-3 py-2 text-sm font-medium hover:bg-muted">
        {pending ? "Saving…" : "Save"}
      </button>
      <div className="w-full">
        <Message state={state} />
      </div>
    </form>
  );
}
