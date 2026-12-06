import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { loadCourse } from "@/lib/courses";
import { isHtml } from "@/lib/rich-text";

import { EditLessonForm } from "../../forms";
import { LessonResourcesEditor, type Resource } from "./lesson-resources-editor";
import { UnlockForm, type QuizOption } from "./unlock-form";

export const metadata: Metadata = { title: "Edit lesson" };

type Params = { params: Promise<{ courseId: string; lessonId: string }> };

/** Older lessons were saved as plain text: turn them into paragraphs for the editor. */
function toEditorHtml(body: string | null): string {
  if (!body) return "";
  if (isHtml(body)) return body;
  const escape = (text: string) =>
    text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  return body
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escape(paragraph).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

export default async function EditLessonPage({ params }: Params) {
  const { courseId, lessonId } = await params;
  const { supabase, course, canManage, sections, lessons } = await loadCourse(courseId);
  if (!canManage) notFound();
  const lesson = lessons.find((l) => l.id === lessonId);
  if (!lesson) notFound();
  const [{ data: resourceRows }, { data: quizRows }] = await Promise.all([
    supabase.schema("lms").from("lesson_resources").select("id, file_name, size_bytes").eq("lesson_id", lesson.id).order("created_at"),
    supabase.schema("lms").from("assessments").select("id, title, is_published, pass_mark").eq("course_id", course.id).order("created_at"),
  ]);
  const ordered = sections.flatMap((s) => lessons.filter((l) => l.section_id === s.id));
  const isFirst = ordered[0]?.id === lesson.id;

  return (
    <main className="container max-w-4xl space-y-6 py-10">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}/manage`} className="text-sm text-muted-foreground hover:underline">
          ← Back to manage {course.code}
        </Link>
        <h1 className="font-display text-3xl font-bold">Edit lesson</h1>
        <p className="text-muted-foreground">
          {lesson.kind === "video" ? "YouTube video" : "Reading"} · {lesson.is_published ? "Published" : "Draft"}
        </p>
      </div>
      <section className="rounded-xl border bg-card p-5">
        <EditLessonForm
          courseId={course.id}
          lesson={{
            id: lesson.id,
            kind: lesson.kind,
            title: lesson.title,
            youtubeUrl: lesson.youtube_video_id ? `https://youtu.be/${lesson.youtube_video_id}` : "",
            body: toEditorHtml(lesson.body),
          }}
        />
      </section>
      <section className="space-y-3 rounded-xl border bg-card p-5">
        <div>
          <h2 className="font-bold">When students can open this lesson</h2>
          <p className="text-sm text-muted-foreground">Locked lessons show in the course outline with a padlock and tell students what to do.</p>
        </div>
        <UnlockForm
          courseId={course.id}
          lessonId={lesson.id}
          afterPrevious={lesson.unlock_after_previous}
          quizId={lesson.unlock_quiz_id}
          quizzes={((quizRows ?? []) as QuizOption[]).map((q) => ({ ...q, pass_mark: q.pass_mark === null ? null : Number(q.pass_mark) }))}
          isFirst={isFirst}
        />
      </section>
      <section className="space-y-3 rounded-xl border bg-card p-5">
        <div>
          <h2 className="font-bold">Downloadable files</h2>
          <p className="text-sm text-muted-foreground">Students who can see this lesson can download these from the lesson page.</p>
        </div>
        <LessonResourcesEditor courseId={course.id} lessonId={lesson.id} resources={(resourceRows ?? []) as Resource[]} />
      </section>
      {lesson.is_published ? null : (
        <p className="text-sm text-muted-foreground">
          <Link href={`/learn/${course.id}/lessons/${lesson.id}`} className="text-primary hover:underline">
            Preview this lesson
          </Link>{" "}
          (only you and other course staff can see drafts).
        </p>
      )}
    </main>
  );
}
