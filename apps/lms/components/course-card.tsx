import Link from "next/link";

import type { CatalogueCourse } from "@/lib/catalogue";
import type { CourseCardData } from "@/lib/course-cards";

/** Gradient backdrops for courses without a cover image, picked by course code. */
const GRADIENTS = [
  "from-indigo-700 to-sky-500",
  "from-emerald-700 to-teal-400",
  "from-rose-700 to-orange-400",
  "from-violet-700 to-fuchsia-400",
  "from-slate-800 to-slate-500",
  "from-amber-600 to-yellow-400",
];

function gradientFor(code: string) {
  let hash = 0;
  for (const ch of code) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return GRADIENTS[hash % GRADIENTS.length];
}

export function CourseThumbnail({ code, url, className = "" }: { code: string; url: string | null; className?: string }) {
  return (
    <div className={`relative aspect-video overflow-hidden bg-muted ${className}`}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="h-full w-full object-cover" />
      ) : (
        <div className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${gradientFor(code)}`}>
          <span className="font-display text-2xl font-bold tracking-wide text-white/90">{code}</span>
        </div>
      )}
    </div>
  );
}

/** Udemy-style course card: thumbnail, bold title, lecturer, then progress. */
export function CourseCard({ course, mode }: { course: CourseCardData; mode: "learning" | "teaching" }) {
  const percent = course.lessonCount ? Math.round((course.completedCount / course.lessonCount) * 100) : 0;
  return (
    <Link href={`/learn/${course.id}`} className="group block">
      <CourseThumbnail
        code={course.code}
        url={course.thumbnailUrl}
        className="rounded-lg border transition group-hover:opacity-90"
      />
      <div className="space-y-1 pt-3">
        <h3 className="line-clamp-2 font-bold leading-snug group-hover:text-primary">{course.title}</h3>
        <p className="truncate text-xs text-muted-foreground">
          {course.code}
          {course.lecturers.length ? ` · ${course.lecturers.join(", ")}` : ""}
        </p>
        {mode === "learning" ? (
          course.lessonCount > 0 ? (
            <div className="space-y-1 pt-1">
              <div className="h-1 overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
              </div>
              <p className="text-xs text-muted-foreground">
                {percent === 0 ? "Start course" : percent === 100 ? "Completed" : `${percent}% complete`}
              </p>
            </div>
          ) : (
            <p className="pt-1 text-xs text-muted-foreground">No lessons yet</p>
          )
        ) : (
          <p className="pt-1 text-xs text-muted-foreground">
            {course.lessonCount} lesson{course.lessonCount === 1 ? "" : "s"} · Manage
          </p>
        )}
      </div>
    </Link>
  );
}

function totalLength(seconds: number) {
  if (seconds <= 0) return null;
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h ? `${h}h ${m}m total` : `${m}min total`;
}

/** Catalogue card (homepage): thumbnail, title, institution and lecturer, course length. */
export function CatalogueCard({
  course,
  badge,
}: {
  course: CatalogueCourse;
  badge?: "Enrolled" | "Teaching" | null;
}) {
  const length = totalLength(course.totalSeconds);
  return (
    <Link href={`/courses/${course.id}`} className="group block">
      <div className="relative">
        <CourseThumbnail code={course.code} url={course.thumbnailUrl} className="rounded-lg border transition group-hover:opacity-90" />
        {badge ? (
          <span className="absolute left-2 top-2 rounded bg-success px-2 py-0.5 text-xs font-bold text-white shadow">{badge}</span>
        ) : null}
      </div>
      <div className="space-y-1 pt-3">
        <h3 className="line-clamp-2 font-bold leading-snug group-hover:text-primary">{course.title}</h3>
        <p className="truncate text-xs text-muted-foreground">
          {course.lecturers.length ? course.lecturers.join(", ") : course.institutionName}
        </p>
        <p className="text-xs text-muted-foreground">
          {[course.code, `${course.lessonCount} lesson${course.lessonCount === 1 ? "" : "s"}`, length].filter(Boolean).join(" · ")}
        </p>
        {course.level ? (
          <span className="inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">
            {/^\d+$/.test(course.level) ? `${course.level} level` : course.level}
          </span>
        ) : null}
      </div>
    </Link>
  );
}
