import { FileText, ListChecks, Lock, Megaphone, MessagesSquare, NotebookPen, PlayCircle, Upload } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { SearchBox } from "@/components/search-box";
import { loadCourse } from "@/lib/courses";
import { cleanQuery, highlight, orFilter, plainText, snippet, textMatches } from "@/lib/search";

export const metadata: Metadata = { title: "Search" };

const LIMIT = 20;

type Result = { key: string; href: string; title: string; text: string; meta?: string; locked?: boolean };
type Group = { id: string; label: string; icon: React.ComponentType<{ className?: string }>; results: Result[] };

function Marked({ text, q }: { text: string; q: string }) {
  return (
    <>
      {highlight(text, q).map((s, i) =>
        s.match ? (
          <mark key={i} className="rounded-sm bg-amber-200 px-0.5 text-foreground dark:bg-amber-500/40">
            {s.text}
          </mark>
        ) : (
          <span key={i}>{s.text}</span>
        )
      )}
    </>
  );
}

/**
 * Finds lessons, work, announcements, discussions and the user's own notes
 * in one course. Every query runs as the signed-in user, so RLS limits the
 * results to what they can already open (no drafts or locked lessons for
 * students, only their own notes).
 */
export default async function SearchPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams?: Promise<{ q?: string }>;
}) {
  const { courseId } = await params;
  const { q: raw } = (await searchParams) ?? {};
  const { supabase, user, course, canManage, settings, lessons } = await loadCourse(courseId);
  if (!canManage && !settings?.is_published) notFound();
  const q = cleanQuery(raw);

  let groups: Group[] = [];
  if (q) {
    const lms = supabase.schema("lms");
    const lessonTitle = new Map(lessons.map((l) => [l.id, l.title]));
    const [assignments, quizzes, announcements, threads, posts, notes] = await Promise.all([
      lms.from("assignments").select("id, title, instructions").eq("course_id", course.id).or(orFilter(["title", "instructions"], q)).limit(LIMIT),
      lms.from("assessments").select("id, title, instructions").eq("course_id", course.id).or(orFilter(["title", "instructions"], q)).limit(LIMIT),
      lms
        .from("announcements")
        .select("id, title, body, created_at")
        .eq("course_id", course.id)
        .or(orFilter(["title", "body"], q))
        .order("created_at", { ascending: false })
        .limit(LIMIT),
      lms
        .from("forum_threads")
        .select("id, title, body, reply_count")
        .eq("course_id", course.id)
        .or(orFilter(["title", "body"], q))
        .order("last_activity_at", { ascending: false })
        .limit(LIMIT),
      lms
        .from("forum_posts")
        .select("id, body, author_name, thread_id, thread:forum_threads(title)")
        .eq("course_id", course.id)
        .ilike("body", `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`)
        .order("created_at", { ascending: false })
        .limit(LIMIT),
      lms
        .from("lesson_notes")
        .select("id, body, lesson_id, video_seconds")
        .eq("course_id", course.id)
        .eq("user_id", user.id)
        .ilike("body", `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`)
        .limit(LIMIT),
    ]);

    const lessonResults: Result[] = lessons
      .filter((l) => textMatches(q, l.title, l.body))
      .slice(0, LIMIT)
      .map((l) => ({
        key: l.id,
        href: `/learn/${course.id}/lessons/${l.id}`,
        title: l.title,
        text: l.locked ? "Locked: open the lesson to see how to unlock it." : snippet(l.body, q),
        meta: [l.kind === "video" ? "Video" : "Reading", canManage && !l.is_published ? "Draft" : null].filter(Boolean).join(" · "),
        locked: Boolean(l.locked),
      }));

    groups = [
      { id: "lessons", label: "Lessons", icon: PlayCircle, results: lessonResults },
      {
        id: "assignments",
        label: "Assignments",
        icon: Upload,
        results: (assignments.data ?? [])
          .filter((a) => textMatches(q, a.title as string, a.instructions as string | null))
          .map((a) => ({ key: a.id as string, href: `/learn/${course.id}/assignments/${a.id}`, title: a.title as string, text: snippet(a.instructions as string | null, q) })),
      },
      {
        id: "quizzes",
        label: "Quizzes",
        icon: ListChecks,
        results: (quizzes.data ?? [])
          .filter((a) => textMatches(q, a.title as string, a.instructions as string | null))
          .map((a) => ({ key: a.id as string, href: `/learn/${course.id}/assessments/${a.id}`, title: a.title as string, text: snippet(a.instructions as string | null, q) })),
      },
      {
        id: "announcements",
        label: "Announcements",
        icon: Megaphone,
        results: (announcements.data ?? [])
          .filter((a) => textMatches(q, a.title as string, a.body as string))
          .map((a) => ({
            key: a.id as string,
            href: `/learn/${course.id}/announcements`,
            title: a.title as string,
            text: snippet(a.body as string, q),
            meta: new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lagos" }).format(new Date(a.created_at as string)),
          })),
      },
      {
        id: "discussions",
        label: "Discussions",
        icon: MessagesSquare,
        results: [
          ...(threads.data ?? []).map((t) => ({
            key: `t-${t.id}`,
            href: `/learn/${course.id}/forum/${t.id}`,
            title: t.title as string,
            text: snippet(t.body as string, q),
            meta: `${t.reply_count} repl${t.reply_count === 1 ? "y" : "ies"}`,
          })),
          ...(posts.data ?? []).map((p) => ({
            key: `p-${p.id}`,
            href: `/learn/${course.id}/forum/${p.thread_id}`,
            title: `Re: ${(p.thread as unknown as { title: string } | null)?.title ?? "Discussion"}`,
            text: snippet(p.body as string, q),
            meta: `Reply by ${(p.author_name as string) || "a member"}`,
          })),
        ],
      },
      {
        id: "notes",
        label: "My notes",
        icon: NotebookPen,
        results: (notes.data ?? []).map((n) => ({
          key: n.id as string,
          href: `/learn/${course.id}/lessons/${n.lesson_id}?tab=notes${n.video_seconds !== null ? `&t=${n.video_seconds}` : ""}`,
          title: lessonTitle.get(n.lesson_id as string) ?? "Lesson note",
          text: snippet(n.body as string, q),
          meta: "Only you can see this",
        })),
      },
    ].filter((g) => g.results.length > 0);
  }

  const total = groups.reduce((n, g) => n + g.results.length, 0);

  return (
    <main className="container max-w-4xl space-y-6 py-10">
      <div className="space-y-3">
        <Link href={`/learn/${course.id}`} className="text-sm text-muted-foreground hover:underline">
          ← Back to {course.code}
        </Link>
        <h1 className="font-display text-3xl font-bold">Search {course.code}</h1>
        <SearchBox courseId={course.id} defaultValue={raw ?? ""} />
      </div>

      {!q ? (
        <p className="text-sm text-muted-foreground">Type at least two letters to search lessons, assignments, quizzes, announcements, discussions and your notes.</p>
      ) : total === 0 ? (
        <div className="space-y-1 rounded-xl border border-dashed p-8 text-center">
          <p className="font-semibold">No results for &ldquo;{q}&rdquo;</p>
          <p className="text-sm text-muted-foreground">Try a shorter word, or check the spelling.</p>
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {total} result{total === 1 ? "" : "s"} for &ldquo;{q}&rdquo;
            {groups.length > 1 ? (
              <>
                {" · "}
                {groups.map((g, i) => (
                  <span key={g.id}>
                    {i ? ", " : ""}
                    <a href={`#${g.id}`} className="text-primary hover:underline">
                      {g.label} ({g.results.length})
                    </a>
                  </span>
                ))}
              </>
            ) : null}
          </p>
          {groups.map((g) => (
            <section key={g.id} id={g.id} className="scroll-mt-20 space-y-2">
              <h2 className="flex items-center gap-2 font-bold">
                <g.icon className="h-4 w-4 text-muted-foreground" /> {g.label}
              </h2>
              <ul className="divide-y overflow-hidden rounded-lg border">
                {g.results.map((r) => (
                  <li key={r.key}>
                    <Link href={r.href} className="block space-y-1 px-4 py-3 hover:bg-muted/60">
                      <span className="flex items-center gap-2 font-medium">
                        {r.locked ? <Lock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Locked" /> : null}
                        <span>
                          <Marked text={plainText(r.title)} q={q} />
                        </span>
                      </span>
                      {r.text ? (
                        <span className="block text-sm text-muted-foreground">
                          <Marked text={r.text} q={q} />
                        </span>
                      ) : null}
                      {r.meta ? <span className="block text-xs text-muted-foreground">{r.meta}</span> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {groups.some((g) => g.results.length >= LIMIT) ? (
            <p className="text-xs text-muted-foreground">
              <FileText className="mr-1 inline h-3.5 w-3.5" aria-hidden />
              Showing the first {LIMIT} matches in each group. Add another word to narrow it down.
            </p>
          ) : null}
        </>
      )}
    </main>
  );
}
