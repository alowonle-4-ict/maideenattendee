import { Bookmark, Clock, NotebookPen } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PrintButton } from "@/components/print-button";
import { loadCourse } from "@/lib/courses";
import { formatVideoTime } from "@/lib/video-clock";

export const metadata: Metadata = { title: "My notes" };

type Params = { params: Promise<{ courseId: string }> };

type Note = { id: string; lesson_id: string; body: string; video_seconds: number | null; created_at: string };

/** A student's own notes and bookmarks for one course, in course order. Private to them. */
export default async function MyNotesPage({ params }: Params) {
  const { courseId } = await params;
  const { supabase, user, course, sections, lessons } = await loadCourse(courseId);

  // RLS returns only the signed-in user's notes and bookmarks.
  const lms = supabase.schema("lms");
  const [{ data: noteRows }, { data: bookmarkRows }] = await Promise.all([
    lms
      .from("lesson_notes")
      .select("id, lesson_id, body, video_seconds, created_at")
      .eq("course_id", courseId)
      .eq("user_id", user.id)
      .order("video_seconds", { ascending: true, nullsFirst: false })
      .order("created_at"),
    lms.from("lesson_bookmarks").select("lesson_id").eq("course_id", courseId).eq("user_id", user.id),
  ]);
  const notes = (noteRows ?? []) as Note[];
  const bookmarked = new Set((bookmarkRows ?? []).map((b) => b.lesson_id as string));

  // Lessons in curriculum order; only lessons the student can still see.
  const ordered = sections.flatMap((s) => lessons.filter((l) => l.section_id === s.id).map((l) => ({ ...l, sectionTitle: s.title })));
  const byLesson = new Map<string, Note[]>();
  for (const n of notes) byLesson.set(n.lesson_id, [...(byLesson.get(n.lesson_id) ?? []), n]);
  const withNotes = ordered.filter((l) => byLesson.has(l.id));
  const bookmarks = ordered.filter((l) => bookmarked.has(l.id));
  const lessonHref = (id: string) => `/learn/${course.id}/lessons/${id}`;

  return (
    <main className="container max-w-3xl space-y-8 py-10 print:py-0">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}`} className="text-sm text-muted-foreground hover:underline print:hidden">
          ← {course.code}
        </Link>
        <h1 className="font-display text-3xl font-bold">My notes</h1>
        <p className="text-muted-foreground">
          {course.code} · {course.title}
        </p>
        <p className="text-xs text-muted-foreground print:hidden">Only you can see your notes and bookmarks.</p>
      </div>

      {withNotes.length ? (
        <div className="print:hidden">
          <PrintButton />
        </div>
      ) : null}

      <section className="space-y-3 print:hidden">
        <h2 className="flex items-center gap-2 font-display text-xl font-bold">
          <Bookmark className="h-5 w-5 text-primary" aria-hidden /> Bookmarked lessons
        </h2>
        {bookmarks.length === 0 ? (
          <p className="text-sm text-muted-foreground">None yet. Use the Bookmark button on a lesson to keep it handy here.</p>
        ) : (
          <ul className="divide-y overflow-hidden rounded-xl border bg-card">
            {bookmarks.map((l) => (
              <li key={l.id}>
                <Link href={lessonHref(l.id)} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-muted/60">
                  <span className="flex-1">
                    <span className="block font-medium">{l.title}</span>
                    <span className="block text-xs text-muted-foreground">{l.sectionTitle}</span>
                  </span>
                  <span className="text-xs font-semibold text-primary">Open →</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="flex items-center gap-2 font-display text-xl font-bold">
          <NotebookPen className="h-5 w-5 text-primary print:hidden" aria-hidden /> Notes
        </h2>
        {withNotes.length === 0 ? (
          <p className="text-sm text-muted-foreground">No notes yet. Open a lesson and use its Notes tab; notes on videos can link to the exact moment.</p>
        ) : (
          withNotes.map((l, i) => (
            <article key={l.id} className="space-y-2 break-inside-avoid">
              {i === 0 || withNotes[i - 1].sectionTitle !== l.sectionTitle ? (
                <p className="pt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{l.sectionTitle}</p>
              ) : null}
              <h3 className="font-semibold">
                <Link href={lessonHref(l.id)} className="hover:underline">
                  {l.title}
                </Link>
              </h3>
              <ul className="space-y-2">
                {byLesson.get(l.id)!.map((n) => (
                  <li key={n.id} className="flex gap-3 rounded-lg border bg-card p-3 text-sm print:border-0 print:p-0">
                    {n.video_seconds !== null ? (
                      <Link
                        href={`${lessonHref(l.id)}?t=${n.video_seconds}`}
                        className="inline-flex h-fit shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary hover:bg-primary/20"
                        title="Open the video at this point"
                      >
                        <Clock className="h-3 w-3 print:hidden" aria-hidden /> {formatVideoTime(n.video_seconds)}
                      </Link>
                    ) : null}
                    <p className="min-w-0 flex-1 whitespace-pre-wrap leading-relaxed">{n.body}</p>
                  </li>
                ))}
              </ul>
            </article>
          ))
        )}
      </section>
    </main>
  );
}
