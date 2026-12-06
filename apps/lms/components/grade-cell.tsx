import type { Cell } from "@/lib/gradebook-calc";

/** One gradebook cell: the percentage, or why there isn't one. */
export function GradeCell({ cell }: { cell: Cell | undefined }) {
  if (!cell || cell.state === "not_due") return <span className="text-muted-foreground">—</span>;
  if (cell.state === "pending") return <span className="text-xs font-medium text-primary">To mark</span>;
  if (cell.state === "missing") return <span className="text-destructive" title="Missing: counts as 0 after the deadline">0</span>;
  return (
    <span className="tabular-nums">
      {Math.round((cell.percent ?? 0) * 10) / 10}
      {cell.late ? <span className="ml-1 text-[10px] font-semibold uppercase text-amber-700">late</span> : null}
    </span>
  );
}

export function LetterBadge({ letter }: { letter: string | null }) {
  if (!letter) return <span className="text-muted-foreground">—</span>;
  const tone = letter === "F" ? "bg-destructive/10 text-destructive" : letter === "A" ? "bg-success/10 text-success" : "bg-muted";
  return <span className={`inline-flex h-6 min-w-6 items-center justify-center rounded-md px-1.5 text-xs font-bold ${tone}`}>{letter}</span>;
}

export const GRADE_RULES = [
  "Each quiz counts as your best attempt; each assignment as its mark out of its total.",
  "Within quizzes and within assignments, every item counts equally.",
  "Work waiting to be marked doesn't count yet.",
  "Missing work counts as 0 once its deadline has passed.",
  "Grades: A 70+, B 60–69, C 50–59, D 45–49, E 40–44, F below 40.",
];
