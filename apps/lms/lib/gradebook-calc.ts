// How a course grade is worked out (tested in gradebook-calc.test.ts). Shown
// to lecturers and students on the gradebook pages:
//
// - Each quiz counts as the student's best attempt, as a percentage.
//   Each assignment counts as its mark out of its total.
// - Within quizzes and within assignments, every item counts equally.
// - Work waiting to be marked doesn't count yet.
// - Missing work counts as 0 once its deadline has passed (a quiz's close
//   time or an assignment's due date); before that, or with no deadline,
//   it doesn't count yet.
// - The total mixes the two averages by the course's weights. If one kind
//   has nothing counted yet, the total is the other kind's average.
// - Letter grades follow the Nigerian university 5-point scale.

export type GradeItem = {
  id: string;
  kind: "quiz" | "assignment";
  title: string;
  deadline: string | null;
};

/** A student's result on one item: percent when marked, or why there isn't one. */
export type ItemResult =
  | { state: "marked"; percent: number; late?: boolean }
  | { state: "pending" } // submitted, waiting for marking
  | { state: "none" }; // nothing submitted

export type CellState = "marked" | "pending" | "missing" | "not_due";
export type Cell = { state: CellState; percent: number | null; late?: boolean };

export type StudentGrade = {
  cells: Record<string, Cell>;
  quizPercent: number | null;
  assignmentPercent: number | null;
  total: number | null;
  letter: string | null;
};

export type Weights = { quiz: number; assignment: number };

const round1 = (n: number) => Math.round(n * 10) / 10;

export function letterGrade(percent: number): string {
  if (percent >= 70) return "A";
  if (percent >= 60) return "B";
  if (percent >= 50) return "C";
  if (percent >= 45) return "D";
  if (percent >= 40) return "E";
  return "F";
}

export function cellFor(item: GradeItem, result: ItemResult | undefined, now: number): Cell {
  if (result?.state === "marked") return { state: "marked", percent: Math.min(100, Math.max(0, result.percent)), late: result.late };
  if (result?.state === "pending") return { state: "pending", percent: null };
  const pastDeadline = item.deadline !== null && Date.parse(item.deadline) < now;
  return pastDeadline ? { state: "missing", percent: 0 } : { state: "not_due", percent: null };
}

function average(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

export function gradeStudent(items: GradeItem[], results: Record<string, ItemResult>, weights: Weights, now = Date.now()): StudentGrade {
  const cells: Record<string, Cell> = {};
  const counted: Record<GradeItem["kind"], number[]> = { quiz: [], assignment: [] };
  for (const item of items) {
    const cell = cellFor(item, results[item.id], now);
    cells[item.id] = cell;
    if (cell.percent !== null) counted[item.kind].push(cell.percent);
  }
  const quiz = average(counted.quiz);
  const assignment = average(counted.assignment);

  // A kind with nothing counted yet, or weighted 0, is left out and the
  // remaining weights are scaled up to 100%.
  const parts = [
    { value: quiz, weight: weights.quiz },
    { value: assignment, weight: weights.assignment },
  ].filter((p) => p.value !== null && p.weight > 0) as { value: number; weight: number }[];
  const weightSum = parts.reduce((s, p) => s + p.weight, 0);
  const total = parts.length ? parts.reduce((s, p) => s + p.value * p.weight, 0) / weightSum : null;

  return {
    cells,
    quizPercent: quiz === null ? null : round1(quiz),
    assignmentPercent: assignment === null ? null : round1(assignment),
    total: total === null ? null : round1(total),
    letter: total === null ? null : letterGrade(total),
  };
}
