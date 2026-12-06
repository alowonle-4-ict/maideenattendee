import { Lock, Pin, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ConfirmButton } from "@/components/confirm-button";
import { PostAuthor } from "@/components/post-author";
import { loadCourse } from "@/lib/courses";

import { deletePost, deleteThread, setThreadFlag } from "../actions";
import { ThreadReplyForm } from "../forms";

export const metadata: Metadata = { title: "Discussion" };

type Params = { params: Promise<{ courseId: string; threadId: string }> };

type Post = { id: string; author_id: string; author_name: string; author_is_staff: boolean; body: string; created_at: string };

const smallButton = "rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-muted";

export default async function ThreadPage({ params }: Params) {
  const { courseId, threadId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(threadId)) notFound();
  const { supabase, user, course, canManage } = await loadCourse(courseId);

  const lms = supabase.schema("lms");
  const [{ data: thread }, { data: postRows }] = await Promise.all([
    lms
      .from("forum_threads")
      .select("id, author_id, author_name, author_is_staff, title, body, is_pinned, is_locked, created_at, updated_at")
      .eq("id", threadId)
      .eq("course_id", courseId)
      .maybeSingle(),
    lms
      .from("forum_posts")
      .select("id, author_id, author_name, author_is_staff, body, created_at")
      .eq("thread_id", threadId)
      .order("created_at")
      .limit(1000),
  ]);
  if (!thread) notFound();
  const posts = (postRows ?? []) as Post[];
  const ids = (extra?: Record<string, string>) => (
    <>
      <input type="hidden" name="courseId" value={course.id} />
      <input type="hidden" name="threadId" value={thread.id as string} />
      {Object.entries(extra ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
    </>
  );
  const isAuthor = thread.author_id === user.id;
  const locked = Boolean(thread.is_locked);
  const pinned = Boolean(thread.is_pinned);

  return (
    <main className="container max-w-3xl space-y-6 py-10">
      <Link href={`/learn/${course.id}/forum`} className="text-sm text-muted-foreground hover:underline">
        ← {course.code} discussions
      </Link>

      <article className="space-y-3 rounded-xl border bg-card p-5">
        <h1 className="flex flex-wrap items-center gap-2 font-display text-2xl font-bold leading-snug">
          {pinned ? <Pin className="h-5 w-5 text-primary" aria-label="Pinned" /> : null}
          {thread.title as string}
        </h1>
        <PostAuthor name={thread.author_name as string} staff={Boolean(thread.author_is_staff)} at={thread.created_at as string} />
        {thread.body ? <p className="whitespace-pre-wrap text-sm leading-relaxed">{thread.body as string}</p> : null}

        {canManage || isAuthor ? (
          <div className="flex flex-wrap gap-2 border-t pt-3">
            {canManage ? (
              <>
                <form action={setThreadFlag}>
                  {ids({ flag: "is_pinned", value: String(!pinned) })}
                  <button type="submit" className={smallButton}>
                    {pinned ? "Unpin" : "Pin to top"}
                  </button>
                </form>
                <form action={setThreadFlag}>
                  {ids({ flag: "is_locked", value: String(!locked) })}
                  <button type="submit" className={smallButton}>
                    {locked ? "Unlock replies" : "Lock replies"}
                  </button>
                </form>
              </>
            ) : null}
            <form action={deleteThread}>
              {ids()}
              <ConfirmButton message="Delete this discussion and all its replies? This can't be undone." className={`${smallButton} text-destructive`}>
                Delete discussion
              </ConfirmButton>
            </form>
          </div>
        ) : null}
      </article>

      <section className="space-y-3" aria-label="Replies">
        <h2 className="font-semibold">
          {posts.length} {posts.length === 1 ? "reply" : "replies"}
        </h2>
        {posts.length ? (
          <ul className="space-y-3">
            {posts.map((p) => (
              <li key={p.id} className={`space-y-1.5 rounded-lg p-3 ${p.author_is_staff ? "bg-primary/5" : "bg-muted/50"}`}>
                <div className="flex items-start justify-between gap-2">
                  <PostAuthor name={p.author_name} staff={p.author_is_staff} at={p.created_at} />
                  {canManage || p.author_id === user.id ? (
                    <form action={deletePost}>
                      {ids({ postId: p.id })}
                      <ConfirmButton message="Delete this reply? This can't be undone." className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive">
                        <Trash2 className="h-3.5 w-3.5" aria-label="Delete reply" />
                      </ConfirmButton>
                    </form>
                  ) : null}
                </div>
                <p className="whitespace-pre-wrap text-sm leading-relaxed">{p.body}</p>
              </li>
            ))}
          </ul>
        ) : null}

        {locked && !canManage ? (
          <p className="flex items-center gap-2 rounded-lg border p-4 text-sm text-muted-foreground">
            <Lock className="h-4 w-4" aria-hidden /> Your lecturer has locked this discussion, so no more replies can be added.
          </p>
        ) : (
          <div className="rounded-xl border bg-card p-4">
            {locked ? (
              <p className="mb-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                <Lock className="h-3.5 w-3.5" aria-hidden /> Locked: only course staff can reply.
              </p>
            ) : null}
            <ThreadReplyForm courseId={course.id} threadId={thread.id as string} />
          </div>
        )}
      </section>
    </main>
  );
}
