"use client";

import { CheckCircle2, Sparkles } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";

import type { GeneratedQuestion } from "@/lib/question-gen-utils";

import { generateFromNotes, saveGeneratedQuestions, type GenerateState, type SaveState } from "./actions";

export type LessonChoice = { id: string; title: string; section: string; words: number };
export type QuizChoice = { id: string; title: string };

const input = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm";
const button =
  "inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60";

type Draft = GeneratedQuestion & { keep: boolean };

export function GenerateQuestions({
  courseId,
  lessons,
  quizzes,
  defaultQuiz,
}: {
  courseId: string;
  lessons: LessonChoice[];
  quizzes: QuizChoice[];
  defaultQuiz: string | null;
}) {
  const [generated, generateAction, generating] = useActionState<GenerateState, FormData>(generateFromNotes, { ok: false, message: null });
  const [saved, saveAction, saving] = useActionState<SaveState, FormData>(saveGeneratedQuestions, { ok: false, message: null });
  const [selected, setSelected] = useState<Set<string>>(() => new Set(lessons.map((l) => l.id)));
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [target, setTarget] = useState<string>(defaultQuiz ?? (quizzes[0]?.id ?? "new"));

  // A new set of questions replaces the list being reviewed.
  const runId = generated.ok ? generated.runId : null;
  useEffect(() => {
    if (generated.ok) setDrafts(generated.questions.map((q) => ({ ...q, keep: true })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId]);

  const sections = [...new Set(lessons.map((l) => l.section))];
  const toggle = (ids: string[], on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  const update = (i: number, change: Partial<Draft>) =>
    setDrafts((prev) => prev.map((d, j) => (j === i ? ({ ...d, ...change } as Draft) : d)));

  if (saved.ok) {
    return (
      <div role="status" className="space-y-3 rounded-xl border border-success/40 bg-success/5 p-5">
        <p className="flex items-center gap-2 font-semibold text-success">
          <CheckCircle2 className="h-5 w-5" aria-hidden /> Added {saved.saved} question{saved.saved === 1 ? "" : "s"} to the quiz.
        </p>
        <p className="text-sm text-muted-foreground">Check the quiz settings and publish it when it&apos;s ready.</p>
        <Link href={`/learn/${courseId}/manage/assessments/${saved.assessmentId}`} className={button}>
          Open the quiz
        </Link>
      </div>
    );
  }

  const kept = drafts.filter((d) => d.keep);
  const payload = JSON.stringify(
    kept.map((d) =>
      d.type === "single_choice"
        ? { type: d.type, prompt: d.prompt, options: d.options, correctIndex: d.correctIndex, points: Number(d.points) }
        : { type: d.type, prompt: d.prompt, guide: d.guide, points: Number(d.points) }
    )
  );

  return (
    <div className="space-y-8">
      <form action={generateAction} className="space-y-5 rounded-xl border bg-card p-5">
        <input type="hidden" name="courseId" value={courseId} />
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">Lessons to use</legend>
          <div className="flex gap-3 text-xs font-medium text-primary">
            <button type="button" onClick={() => toggle(lessons.map((l) => l.id), true)} className="hover:underline">
              Select all
            </button>
            <button type="button" onClick={() => toggle(lessons.map((l) => l.id), false)} className="hover:underline">
              Clear
            </button>
          </div>
          <div className="max-h-80 space-y-3 overflow-y-auto rounded-lg border p-3">
            {sections.map((section) => {
              const inSection = lessons.filter((l) => l.section === section);
              const all = inSection.every((l) => selected.has(l.id));
              return (
                <div key={section} className="space-y-1">
                  <label className="flex items-center gap-2 text-sm font-semibold">
                    <input type="checkbox" checked={all} onChange={(e) => toggle(inSection.map((l) => l.id), e.target.checked)} className="h-4 w-4" />
                    {section}
                  </label>
                  {inSection.map((l) => (
                    <label key={l.id} className="ml-6 flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        name="lessonIds"
                        value={l.id}
                        checked={selected.has(l.id)}
                        onChange={(e) => toggle([l.id], e.target.checked)}
                        className="h-4 w-4"
                      />
                      <span>{l.title}</span>
                      <span className="text-xs text-muted-foreground">{l.words} words</span>
                    </label>
                  ))}
                </div>
              );
            })}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-4">
          <label className="space-y-1.5 text-sm font-medium">
            <span>Multiple choice</span>
            <input type="number" name="mcqCount" min={0} max={50} defaultValue={10} className={input} />
          </label>
          <label className="space-y-1.5 text-sm font-medium">
            <span>Essay</span>
            <input type="number" name="essayCount" min={0} max={10} defaultValue={2} className={input} />
          </label>
          <label className="space-y-1.5 text-sm font-medium">
            <span>Marks per essay</span>
            <input type="number" name="essayMarks" min={1} max={100} defaultValue={10} className={input} />
          </label>
          <label className="space-y-1.5 text-sm font-medium">
            <span>Difficulty</span>
            <select name="difficulty" defaultValue="medium" className={input}>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </label>
        </div>

        <button type="submit" disabled={generating || selected.size === 0} className={button}>
          <Sparkles className="h-4 w-4" aria-hidden /> {generating ? "Writing questions… (up to a minute or two)" : drafts.length ? "Generate a new set" : "Generate questions"}
        </button>
        {!generated.ok && generated.message ? (
          <p role="alert" className="text-sm text-destructive">
            {generated.message}
          </p>
        ) : null}
      </form>

      {drafts.length ? (
        <section className="space-y-4" aria-labelledby="review-heading">
          <div>
            <h2 id="review-heading" className="text-lg font-semibold">
              Review the questions
            </h2>
            <p className="text-sm text-muted-foreground">
              Edit anything, untick questions you don&apos;t want, then add the rest to a quiz. AI can make mistakes:
              check each answer against your notes.
            </p>
            {generated.ok && generated.truncated ? (
              <p className="mt-1 text-sm text-amber-700">The notes were very long, so only the first part was used. Choose fewer lessons to cover the rest.</p>
            ) : null}
          </div>

          <ol className="space-y-3">
            {drafts.map((d, i) => (
              <li key={i} className={`space-y-3 rounded-xl border bg-card p-4 ${d.keep ? "" : "opacity-50"}`}>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <label className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <input type="checkbox" checked={d.keep} onChange={(e) => update(i, { keep: e.target.checked })} className="h-4 w-4" />
                    {i + 1}. {d.type === "essay" ? "Essay" : "Multiple choice"}
                  </label>
                  <span>{d.lesson ? `From: ${d.lesson}` : ""}</span>
                </div>
                <label className="block space-y-1 text-sm">
                  <span className="sr-only">Question {i + 1}</span>
                  <textarea value={d.prompt} onChange={(e) => update(i, { prompt: e.target.value })} rows={2} className={input} />
                </label>

                {d.type === "single_choice" ? (
                  <fieldset className="space-y-1.5">
                    <legend className="text-xs font-medium text-muted-foreground">Options (select the correct one)</legend>
                    {d.options.map((o, j) => (
                      <div key={j} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name={`correct-${i}`}
                          checked={d.correctIndex === j}
                          onChange={() => update(i, { correctIndex: j })}
                          aria-label={`Option ${String.fromCharCode(65 + j)} is correct`}
                          className="h-4 w-4"
                        />
                        <span className="w-4 text-xs font-semibold">{String.fromCharCode(65 + j)}</span>
                        <input
                          value={o}
                          onChange={(e) => update(i, { options: d.options.map((x, k) => (k === j ? e.target.value : x)) })}
                          aria-label={`Option ${String.fromCharCode(65 + j)}`}
                          className={`${input} py-1.5 ${d.correctIndex === j ? "border-success" : ""}`}
                        />
                      </div>
                    ))}
                    {d.explanation ? <p className="text-xs text-muted-foreground">Why: {d.explanation}</p> : null}
                  </fieldset>
                ) : (
                  <label className="block space-y-1 text-sm">
                    <span className="text-xs font-medium text-muted-foreground">Marking guide (only you see this)</span>
                    <textarea value={d.guide} onChange={(e) => update(i, { guide: e.target.value })} rows={4} className={input} />
                  </label>
                )}

                <label className="flex items-center gap-2 text-sm">
                  <span className="text-xs font-medium text-muted-foreground">Marks</span>
                  <input
                    type="number"
                    min={0.25}
                    max={100}
                    step={0.25}
                    value={d.points}
                    onChange={(e) => update(i, { points: Number(e.target.value) })}
                    className={`${input} w-24 py-1.5`}
                  />
                </label>
              </li>
            ))}
          </ol>

          <form action={saveAction} className="space-y-3 rounded-xl border bg-card p-5">
            <input type="hidden" name="courseId" value={courseId} />
            <input type="hidden" name="questions" value={payload} />
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1.5 text-sm font-medium">
                <span>Add to</span>
                <select name="assessmentId" value={target} onChange={(e) => setTarget(e.target.value)} className={input}>
                  {quizzes.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.title}
                    </option>
                  ))}
                  <option value="new">A new quiz…</option>
                </select>
              </label>
              {target === "new" ? (
                <label className="space-y-1.5 text-sm font-medium">
                  <span>New quiz title</span>
                  <input name="newTitle" required maxLength={200} placeholder="e.g. Test 1: Introduction" className={input} />
                </label>
              ) : null}
            </div>
            <button type="submit" disabled={saving || kept.length === 0} className={button}>
              {saving ? "Saving…" : `Add ${kept.length} question${kept.length === 1 ? "" : "s"} to the quiz`}
            </button>
            {saved.message ? (
              <p role="alert" className="text-sm text-destructive">
                {saved.message}
              </p>
            ) : null}
          </form>
        </section>
      ) : null}
    </div>
  );
}
