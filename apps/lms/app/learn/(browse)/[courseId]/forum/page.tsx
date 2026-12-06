import { Lock, MessageCircle, MessagesSquare, Pin, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PostAuthor, ago } from "@/components/post-author";
import { loadCourse } from "@/lib/courses";

import { NewThreadForm } from "./forms";

export const metadata: Metadata = { title: "Discussions" };

type Params = { params: Promise<{ courseId: string }>; searchParams: Promise<{ q?: string }> };

type Thread = {
  id: string;
  title: string;
  author_name: string;
  author_is_staff: boolean;
  is_pinned: boolean;
  is_locked: boolean;
  reply_count: number;
  last_reply_name: string | null;
  last_activity_at: string;
  created_at: string;
};

export default async function ForumPage({ params, searchParams }: Params) {
  const { courseId } = await params;
  const { q } = await searchParams;
  const search = (q ?? "").trim().slice(0, 100);
  const { supabase, course } = await loadCourse(courseId);

  // RLS returns threads only to people who can view the course.
  let query = supabase
    .schema("lms")
    .from("forum_threads")
    .select("id, title, author_name, author_is_staff, is_pinned, is_locked, reply_count, last_reply_name, last_activity_at, created_at")
    .eq("course_id", courseId)
    .order("is_pinned", { ascending: false })
    .order("last_activity_at", { ascending: false })
    .limit(200);
  // Escape LIKE wildcards so a search for "100%" matches literally.
  if (search) query = query.ilike("title", `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  const { data } = await query;
  const threads = (data ?? []) as Thread[];

  return (
    <main className="container max-w-3xl space-y-6 py-10">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}`} className="text-sm text-muted-foreground hover:underline">
          ← {course.code}
        </Link>
        <h1 className="font-display text-3xl font-bold">Discussions</h1>
        <p className="text-muted-foreground">
          Talk about anything in {course.code} with your classmates and lecturer. For a question about one lesson, use the Q&amp;A tab on that lesson.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <NewThreadForm courseId={course.id} />
        <form className="flex items-center gap-2" role="search">
          <label className="sr-only" htmlFor="forum-search">
            Search discussions
          </label>
          <input
            id="forum-search"
            name="q"
            defaultValue={search}
            placeholder="Search titles"
            className="w-48 rounded-lg border border-input bg-background px-3 py-2 text-sm"
          />
          <button type="submit" className="rounded-lg border p-2 hover:bg-muted" aria-label="Search">
            <Search className="h-4 w-4" aria-hidden />
          </button>
        </form>
      </div>

      {threads.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          <MessagesSquare className="mx-auto mb-2 h-8 w-8" aria-hidden />
          {search ? (
            <>
              No discussions match &quot;{search}&quot;.{" "}
              <Link href={`/learn/${course.id}/forum`} className="text-primary hover:underline">
                Show all
              </Link>
            </>
          ) : (
            "No discussions yet. Start one to ask the class something, share a resource or plan a study group."
          )}
        </div>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {threads.map((t) => (
            <li key={t.id} className={t.is_pinned ? "bg-primary/5" : undefined}>
              <Link href={`/learn/${course.id}/forum/${t.id}`} className="flex gap-3 px-4 py-3 hover:bg-muted/60">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="flex items-center gap-1.5 font-semibold leading-snug">
                    {t.is_pinned ? <Pin className="h-3.5 w-3.5 shrink-0 text-primary" aria-label="Pinned" /> : null}
                    {t.is_locked ? <Lock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Locked" /> : null}
                    <span className="min-w-0">{t.title}</span>
                  </p>
                  <PostAuthor name={t.author_name} staff={t.author_is_staff} at={t.created_at} />
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden /> {t.reply_count}
                  </span>
                  {t.reply_count > 0 && t.last_reply_name ? (
                    <span className="max-w-40 truncate text-right">
                      {t.last_reply_name}, {ago(t.last_activity_at)}
                    </span>
                  ) : null}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
