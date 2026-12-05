"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import { addCodingQuestion, addQuestion, createAssessment, saveAssessment, type FormState } from "./actions";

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

export function CreateAssessmentForm({ courseId }: { courseId: string }) {
  const [state, action, pending] = useActionState(createAssessment, initial);
  return (
    <form action={action} className="flex flex-wrap items-start gap-2">
      <input type="hidden" name="courseId" value={courseId} />
      <input name="title" placeholder="Quiz title, e.g. Week 1 check" required maxLength={200} className={`${input} flex-1`} />
      <button type="submit" disabled={pending} className={button}>
        {pending ? "Creating…" : "Create quiz"}
      </button>
      <div className="w-full">
        <Message state={state} />
      </div>
    </form>
  );
}

export type AssessmentFormValues = {
  title: string;
  instructions: string;
  timeLimit: string;
  maxAttempts: string;
  passMark: string;
  opensAt: string;
  closesAt: string;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  isPublished: boolean;
};

export function AssessmentSettingsForm({
  courseId,
  assessmentId,
  values,
}: {
  courseId: string;
  assessmentId: string;
  values: AssessmentFormValues;
}) {
  const [state, action, pending] = useActionState(saveAssessment, initial);
  const label = "block space-y-1.5 text-sm font-medium";
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="assessmentId" value={assessmentId} />
      <label className={label}>
        <span>Title</span>
        <input name="title" defaultValue={values.title} required maxLength={200} className={input} />
      </label>
      <label className={label}>
        <span>Instructions</span>
        <textarea name="instructions" defaultValue={values.instructions} rows={3} maxLength={5000} className={input} />
      </label>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className={label}>
          <span>Time limit (minutes)</span>
          <input name="timeLimit" type="number" min={1} max={600} defaultValue={values.timeLimit} placeholder="No limit" className={input} />
        </label>
        <label className={label}>
          <span>Attempts allowed</span>
          <input name="maxAttempts" type="number" min={1} max={100} defaultValue={values.maxAttempts} required className={input} />
        </label>
        <label className={label}>
          <span>Pass mark (%)</span>
          <input name="passMark" type="number" min={0} max={100} defaultValue={values.passMark} placeholder="None" className={input} />
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>
          <span>Opens (Lagos time)</span>
          <input name="opensAt" type="datetime-local" defaultValue={values.opensAt} className={input} />
        </label>
        <label className={label}>
          <span>Closes (Lagos time)</span>
          <input name="closesAt" type="datetime-local" defaultValue={values.closesAt} className={input} />
        </label>
      </div>
      <div className="space-y-2 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="shuffleQuestions" defaultChecked={values.shuffleQuestions} className="h-4 w-4" />
          Shuffle question order for each attempt
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="shuffleOptions" defaultChecked={values.shuffleOptions} className="h-4 w-4" />
          Shuffle answer options
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="isPublished" defaultChecked={values.isPublished} className="h-4 w-4" />
          Published: registered students can take this quiz
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={button}>
          {pending ? "Saving…" : "Save settings"}
        </button>
        <Message state={state} />
      </div>
    </form>
  );
}

const TYPES = [
  ["single_choice", "Single choice"],
  ["multiple_choice", "Multiple choice (several correct)"],
  ["true_false", "True / false"],
  ["short_answer", "Short answer"],
  ["numeric", "Numeric"],
  ["essay", "Essay (marked by you)"],
] as const;

export function AddQuestionForm({ courseId, assessmentId }: { courseId: string; assessmentId: string }) {
  const [state, action, pending] = useActionState(addQuestion, initial);
  const [type, setType] = useState<(typeof TYPES)[number][0]>("single_choice");
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);

  return (
    <form ref={ref} action={action} className="space-y-3 rounded-xl border border-dashed p-5">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="assessmentId" value={assessmentId} />
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <select name="type" value={type} onChange={(e) => setType(e.target.value as typeof type)} className={input}>
          {TYPES.map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm">
          Marks
          <input name="points" type="number" min={0.25} max={100} step={0.25} defaultValue={1} required className={`${input} w-20`} />
        </label>
      </div>
      <textarea name="prompt" placeholder="Question" rows={2} required maxLength={5000} className={input} />

      {type === "single_choice" || type === "multiple_choice" ? (
        <label className="block space-y-1 text-sm">
          <span className="text-muted-foreground">
            One option per line. Put <code className="rounded bg-muted px-1">*</code> before{" "}
            {type === "single_choice" ? "the correct option" : "every correct option"}.
          </span>
          <textarea
            name="options"
            rows={4}
            required
            placeholder={type === "single_choice" ? "Lagos\n*Abuja\nKano\nIbadan" : "*2\n4\n*5\n*7"}
            className={`${input} font-mono`}
          />
        </label>
      ) : null}

      {type === "true_false" ? (
        <div className="flex gap-4 text-sm">
          <span className="text-muted-foreground">The statement is</span>
          {["true", "false"].map((v) => (
            <label key={v} className="flex items-center gap-1.5">
              <input type="radio" name="correct" value={v} required />
              {v === "true" ? "True" : "False"}
            </label>
          ))}
        </div>
      ) : null}

      {type === "short_answer" ? (
        <>
          <label className="block space-y-1 text-sm">
            <span className="text-muted-foreground">Accepted answers, one per line (extra spaces are ignored)</span>
            <textarea name="accepted" rows={3} required placeholder={"photosynthesis\nphoto synthesis"} className={input} />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="caseSensitive" className="h-4 w-4" />
            Case-sensitive
          </label>
        </>
      ) : null}

      {type === "essay" ? (
        <label className="block space-y-1 text-sm">
          <span className="text-muted-foreground">Marking guide (optional, only you and other markers see it)</span>
          <textarea name="guide" rows={3} maxLength={5000} placeholder="Key points a full-marks answer covers" className={input} />
        </label>
      ) : null}

      {type === "numeric" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span className="text-muted-foreground">Correct answer</span>
            <input name="value" type="number" step="any" required className={input} />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-muted-foreground">Accept within ± (optional)</span>
            <input name="tolerance" type="number" step="any" min={0} placeholder="0" className={input} />
          </label>
        </div>
      ) : null}

      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={button}>
          {pending ? "Adding…" : "Add question"}
        </button>
        <Message state={state} />
      </div>
    </form>
  );
}

const LANGUAGE_CHOICES = [
  ["python", "Python 3"],
  ["javascript", "JavaScript"],
  ["java", "Java"],
  ["cpp", "C++"],
  ["c", "C"],
] as const;

/** Coding question: languages, starter code, comparison, limits and test cases. */
export function AddCodingQuestionForm({
  courseId,
  assessmentId,
  runnerReady,
}: {
  courseId: string;
  assessmentId: string;
  runnerReady: boolean;
}) {
  const [state, action, pending] = useActionState(addCodingQuestion, initial);
  const [rows, setRows] = useState(3);
  const [compareMode, setCompareMode] = useState("trim");
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) {
      ref.current?.reset();
      setRows(3);
      setCompareMode("trim");
    }
  }, [state]);

  return (
    <form ref={ref} action={action} className="space-y-4 rounded-xl border border-dashed p-5">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="assessmentId" value={assessmentId} />
      {!runnerReady ? (
        <p className="rounded-lg bg-warning/10 p-3 text-sm text-warning">
          The code runner (Judge0) isn&apos;t connected yet. You can add coding questions now; students&apos; code is saved and
          shows as &quot;needs marking&quot; until it&apos;s connected.
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <textarea
          name="prompt"
          rows={4}
          required
          maxLength={10000}
          placeholder={"Task, e.g. Read a name from input and print \"Hello, <name>!\""}
          className={input}
        />
        <label className="flex items-start gap-2 text-sm">
          Marks
          <input name="points" type="number" min={0.25} max={100} step={0.25} defaultValue={5} required className={`${input} w-20`} />
        </label>
      </div>

      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium">Languages students may use</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          {LANGUAGE_CHOICES.map(([value, label]) => (
            <label key={value} className="flex items-center gap-1.5">
              <input type="checkbox" name="languages" value={value} defaultChecked={value === "python"} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <label className="block space-y-1 text-sm">
        <span className="font-medium">Starter code (optional, for the first language ticked)</span>
        <textarea name="starter" rows={4} maxLength={20000} placeholder="Leave blank to use a simple template" className={`${input} font-mono`} />
      </label>

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Compare output</span>
          <select name="compareMode" value={compareMode} onChange={(e) => setCompareMode(e.target.value)} className={input}>
            <option value="trim">Ignore trailing spaces (recommended)</option>
            <option value="exact">Exactly</option>
            <option value="float">Numbers within a margin</option>
          </select>
        </label>
        {compareMode === "float" ? (
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Margin (±)</span>
            <input name="tolerance" type="number" step="any" min={0} placeholder="0.000001" className={input} />
          </label>
        ) : null}
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Time limit per test (ms)</span>
          <input name="timeLimitMs" type="number" min={100} max={15000} defaultValue={2000} className={input} />
        </label>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Test cases</legend>
        <p className="text-xs text-muted-foreground">
          The program gets the input on standard input; its printed output must match. Students see sample tests and can
          run them; hidden tests are used only for marking.
        </p>
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_1fr_auto]">
            <textarea name="caseInput" rows={2} placeholder={`Input ${i + 1}`} className={`${input} font-mono`} />
            <textarea name="caseExpected" rows={2} placeholder={`Expected output ${i + 1}`} className={`${input} font-mono`} />
            <label className="flex items-center gap-1.5 text-xs">
              <input type="checkbox" name="caseHidden" value={String(i)} defaultChecked={i > 0} />
              Hidden
            </label>
          </div>
        ))}
        {rows < 30 ? (
          <button type="button" onClick={() => setRows((r) => r + 1)} className="text-sm font-medium text-primary hover:underline">
            + Add test case
          </button>
        ) : null}
      </fieldset>

      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={button}>
          {pending ? "Adding…" : "Add coding question"}
        </button>
        <Message state={state} />
      </div>
    </form>
  );
}
