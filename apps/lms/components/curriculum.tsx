import { CheckCircle2, Circle, FileText, ListChecks, Lock, PlayCircle } from "lucide-react";
import Link from "next/link";

import type { Lesson, Section } from "@/lib/courses";
import { lockMessage } from "@/lib/lesson-locks";

export function formatTotal(seconds: number) {
  if (seconds <= 0) return null;
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}min`;
}

function lessonLength(lesson: Lesson) {
  if (lesson.kind !== "video") return null;
  if (!lesson.duration_seconds) return null;
  const m = Math.floor(lesson.duration_seconds / 60);
  const s = lesson.duration_seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function LessonIcon({ lesson }: { lesson: Lesson }) {
  const cls = "h-4 w-4 shrink-0 text-muted-foreground";
  if (lesson.locked) return <Lock className={cls} aria-hidden />;
  if (lesson.kind === "video") return <PlayCircle className={cls} aria-hidden />;
  if (lesson.kind === "quiz") return <ListChecks className={cls} aria-hidden />;
  return <FileText className={cls} aria-hidden />;
}

/**
 * Udemy-style "Course content": collapsible sections with lecture count and
 * total length. `variant="sidebar"` is the compact list beside the player,
 * with a completion tick per lesson and the current lesson highlighted.
 */
export function Curriculum({
  courseId,
  sections,
  lessons,
  completed,
  currentLessonId,
  showDrafts,
  variant,
}: {
  courseId: string;
  sections: Section[];
  lessons: Lesson[];
  completed: Set<string>;
  currentLessonId?: string;
  showDrafts: boolean;
  variant: "landing" | "sidebar";
}) {
  const sidebar = variant === "sidebar";

  return (
    <div className={sidebar ? "" : "overflow-hidden rounded-lg border"}>
      {sections.map((section, index) => {
        const items = lessons.filter((l) => l.section_id === section.id);
        const total = items.reduce((sum, l) => sum + (l.duration_seconds ?? 0), 0);
        const done = items.filter((l) => completed.has(l.id)).length;
        const containsCurrent = items.some((l) => l.id === currentLessonId);

        return (
          <details
            key={section.id}
            open={sidebar ? containsCurrent || index === 0 : index === 0}
            className="group border-b last:border-b-0"
          >
            <summary className="flex cursor-pointer list-none items-start justify-between gap-3 bg-muted/60 px-4 py-3 hover:bg-muted [&::-webkit-details-marker]:hidden">
              <span className="font-bold leading-snug">
                {sidebar ? `Section ${index + 1}: ` : ""}
                {section.title}
              </span>
              <span className="shrink-0 pt-0.5 text-xs text-muted-foreground">
                {sidebar
                  ? `${done} / ${items.length}${formatTotal(total) ? ` | ${formatTotal(total)}` : ""}`
                  : `${items.length} lecture${items.length === 1 ? "" : "s"}${formatTotal(total) ? ` • ${formatTotal(total)}` : ""}`}
              </span>
            </summary>

            {items.length === 0 ? (
              <p className="px-4 py-3 text-sm text-muted-foreground">No lessons yet.</p>
            ) : (
              <ul>
                {items.map((lesson) => {
                  const isDone = completed.has(lesson.id);
                  const isCurrent = lesson.id === currentLessonId;
                  return (
                    <li key={lesson.id}>
                      <Link
                        href={`/learn/${courseId}/lessons/${lesson.id}`}
                        aria-current={isCurrent ? "page" : undefined}
                        title={lesson.locked ? lockMessage(lesson.locked) : undefined}
                        className={`flex items-start gap-3 px-4 py-2.5 text-sm hover:bg-muted/60 ${
                          isCurrent ? "bg-primary/10" : ""
                        }`}
                      >
                        {sidebar ? (
                          lesson.locked ? (
                            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-label="Locked" />
                          ) : isDone ? (
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-label="Completed" />
                          ) : (
                            <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-label="Not completed" />
                          )
                        ) : (
                          <span className="mt-0.5">
                            <LessonIcon lesson={lesson} />
                          </span>
                        )}
                        <span className="flex-1 space-y-0.5">
                          <span className={`block ${isCurrent ? "font-semibold" : ""} ${lesson.locked ? "text-muted-foreground" : ""}`}>{lesson.title}</span>
                          {sidebar ? (
                            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                              <LessonIcon lesson={lesson} />
                              {lesson.locked ? "Locked" : lessonLength(lesson) ?? (lesson.kind === "video" ? "Video" : "Reading")}
                            </span>
                          ) : null}
                        </span>
                        {showDrafts && !lesson.is_published ? (
                          <span className="text-xs text-warning">Draft</span>
                        ) : null}
                        {!sidebar ? (
                          <span className="text-xs text-muted-foreground">{lessonLength(lesson) ?? ""}</span>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </details>
        );
      })}
    </div>
  );
}
