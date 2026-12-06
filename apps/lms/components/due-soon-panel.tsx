import { AlarmClock, FileUp, ListChecks } from "lucide-react";
import Link from "next/link";

import { DUE_WINDOW_DAYS, dueLabel, type DueItem } from "@/lib/due-soon-calc";

const when = new Intl.DateTimeFormat("en-NG", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Africa/Lagos",
});

/** Upcoming and overdue work for a student. Renders nothing when there's none. */
export function DueSoonPanel({ items, showCourse }: { items: DueItem[]; showCourse: boolean }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="due-soon-heading" className="space-y-3">
      <h2 id="due-soon-heading" className="flex items-center gap-2 font-display text-2xl font-bold">
        <AlarmClock className="h-6 w-6 text-warning" aria-hidden /> Due soon
      </h2>
      <p className="text-sm text-muted-foreground">
        Work due in the next {DUE_WINDOW_DAYS} days that you haven&apos;t submitted yet, and late work you can still hand in.
      </p>
      <ul className="divide-y overflow-hidden rounded-lg border bg-card">
        {items.map((item) => {
          const href = `/learn/${item.courseId}/${item.kind === "quiz" ? "assessments" : "assignments"}/${item.id}`;
          const Icon = item.kind === "quiz" ? ListChecks : FileUp;
          const overdue = item.state === "overdue";
          return (
            <li key={`${item.kind}-${item.id}`}>
              <Link href={href} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm hover:bg-muted/60">
                <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">
                    {showCourse ? <span className="mr-1.5 text-muted-foreground">{item.courseCode}</span> : null}
                    {item.title}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {item.kind === "quiz" ? "Quiz closes" : "Due"} {when.format(new Date(item.deadline!))}
                    {item.inProgress ? " · started, not submitted" : ""}
                    {overdue ? " · late work accepted" : ""}
                  </span>
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    overdue ? "bg-destructive/10 text-destructive" : item.days <= 1 ? "bg-warning/15 text-warning" : "bg-muted text-muted-foreground"
                  }`}
                >
                  {dueLabel(item)}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
