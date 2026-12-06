// Course badges, worked out from a student's own progress. Pure, so the
// rules are tested without a database. Once earned, a badge is stored and
// kept even if the course changes later (see lib/badges-server.ts).

export type BadgeIcon = "footprints" | "layers" | "trophy" | "target" | "clock";

export type BadgeStatus = {
  key: string;
  title: string;
  description: string;
  icon: BadgeIcon;
  earned: boolean;
  earnedAt: string | null;
  done: number;
  total: number;
};

export type BadgeInput = {
  sections: { id: string; title: string }[];
  lessons: { id: string; section_id: string }[];
  completedAt: Map<string, string>;
  quizzes: { id: string; passMark: number | null }[];
  attempts: { assessmentId: string; score: number | null; maxScore: number | null; submittedAt: string | null }[];
  assignments: { id: string; dueAt: string | null }[];
  submissions: { assignmentId: string; isLate: boolean; submittedAt: string }[];
};

export const DEFAULT_PASS = 50;
export const MIN_ON_TIME = 2;

const latest = (dates: (string | null | undefined)[]) => dates.filter((d): d is string => Boolean(d)).sort().at(-1) ?? null;
const earliest = (dates: (string | null | undefined)[]) => dates.filter((d): d is string => Boolean(d)).sort()[0] ?? null;

function badge(b: Omit<BadgeStatus, "earned" | "earnedAt">, earnedAt: string | null): BadgeStatus {
  const earned = b.total > 0 && b.done >= b.total;
  return { ...b, earned, earnedAt: earned ? earnedAt : null };
}

export function computeBadges(input: BadgeInput): BadgeStatus[] {
  const lessonIds = new Set(input.lessons.map((l) => l.id));
  const done = input.lessons.filter((l) => input.completedAt.has(l.id));
  const out: BadgeStatus[] = [];

  out.push(
    badge(
      { key: "first-lesson", title: "First steps", description: "Complete your first lesson.", icon: "footprints", done: Math.min(done.length, 1), total: lessonIds.size ? 1 : 0 },
      earliest(done.map((l) => input.completedAt.get(l.id))),
    ),
  );

  for (const s of input.sections) {
    const inSection = input.lessons.filter((l) => l.section_id === s.id);
    if (!inSection.length) continue;
    const finished = inSection.filter((l) => input.completedAt.has(l.id));
    out.push(
      badge(
        { key: `section:${s.id}`, title: `Finished ${s.title}`.slice(0, 120), description: `Complete every lesson in “${s.title}”.`, icon: "layers", done: finished.length, total: inSection.length },
        latest(finished.map((l) => input.completedAt.get(l.id))),
      ),
    );
  }

  out.push(
    badge(
      { key: "course-complete", title: "Course complete", description: "Complete every lesson in the course.", icon: "trophy", done: done.length, total: lessonIds.size },
      latest(done.map((l) => input.completedAt.get(l.id))),
    ),
  );

  // Quiz ace: the first passing attempt of every quiz.
  const passedAt = input.quizzes.map((q) => {
    const mark = q.passMark ?? DEFAULT_PASS;
    return earliest(
      input.attempts
        .filter((a) => a.assessmentId === q.id && a.score !== null && a.maxScore && (a.score / a.maxScore) * 100 >= mark)
        .map((a) => a.submittedAt ?? "1970-01-01T00:00:00Z"),
    );
  });
  out.push(
    badge(
      {
        key: "quiz-ace",
        title: "Quiz ace",
        description: `Pass every quiz (${DEFAULT_PASS}% or the quiz's pass mark).`,
        icon: "target",
        done: passedAt.filter(Boolean).length,
        total: input.quizzes.length,
      },
      latest(passedAt),
    ),
  );

  // Always on time: every assignment with a due date handed in before it, once there are at least two.
  const dated = input.assignments.filter((a) => a.dueAt);
  const onTime = dated
    .map((a) => input.submissions.find((s) => s.assignmentId === a.id && !s.isLate))
    .filter((s): s is BadgeInput["submissions"][number] => Boolean(s));
  out.push(
    badge(
      {
        key: "on-time",
        title: "Always on time",
        description: `Hand in every assignment before its due date (at least ${MIN_ON_TIME}).`,
        icon: "clock",
        done: onTime.length,
        total: dated.length >= MIN_ON_TIME ? dated.length : 0,
      },
      latest(onTime.map((s) => s.submittedAt)),
    ),
  );

  // Badges that can't apply to this course (no quizzes, too few assignments) are left out.
  return out.filter((b) => b.total > 0);
}

/** Stored badges win: once earned, a badge stays earned with its original date. */
export function mergeStored(computed: BadgeStatus[], stored: { key: string; title: string; earnedAt: string }[]): BadgeStatus[] {
  const byKey = new Map(stored.map((s) => [s.key, s]));
  const merged = computed.map((b) => {
    const s = byKey.get(b.key);
    return s ? { ...b, earned: true, earnedAt: s.earnedAt, done: Math.max(b.done, b.total) } : b;
  });
  const known = new Set(computed.map((b) => b.key));
  for (const s of stored) {
    if (known.has(s.key)) continue;
    merged.push({ key: s.key, title: s.title, description: "", icon: iconFor(s.key), earned: true, earnedAt: s.earnedAt, done: 1, total: 1 });
  }
  return merged.sort((a, b) => Number(b.earned) - Number(a.earned) || (a.earnedAt ?? "").localeCompare(b.earnedAt ?? ""));
}

export function iconFor(key: string): BadgeIcon {
  if (key.startsWith("section:")) return "layers";
  return ({ "first-lesson": "footprints", "course-complete": "trophy", "quiz-ace": "target", "on-time": "clock" } as Record<string, BadgeIcon>)[key] ?? "trophy";
}
