import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { loadCourse } from "@/lib/courses";
import { isQuestionGenerationConfigured } from "@/lib/question-gen";
import { htmlToPlainText } from "@/lib/rich-text";

import { GenerateQuestions, type LessonChoice } from "./generate-form";

export const metadata: Metadata = { title: "Generate questions" };
// Writing a large set of questions can take a minute or two.
export const maxDuration = 300;

type Params = { params: Promise<{ courseId: string }>; searchParams: Promise<{ quiz?: string }> };

export default async function GenerateQuestionsPage({ params, searchParams }: Params) {
  const { courseId } = await params;
  const { quiz } = await searchParams;
  const { supabase, course, canManage, sections, lessons } = await loadCourse(courseId);
  if (!canManage) notFound();

  const { data: quizzes } = await supabase
    .schema("lms")
    .from("assessments")
    .select("id, title")
    .eq("course_id", courseId)
    .order("created_at");

  const sectionTitle = new Map(sections.map((s) => [s.id, s.title]));
  const sectionOrder = new Map(sections.map((s, i) => [s.id, i]));
  const choices: LessonChoice[] = lessons
    .filter((l) => l.body)
    .sort((a, b) => (sectionOrder.get(a.section_id) ?? 0) - (sectionOrder.get(b.section_id) ?? 0) || a.position - b.position)
    .map((l) => {
      const text = htmlToPlainText(l.body ?? "");
      return { id: l.id, title: l.title, section: sectionTitle.get(l.section_id) ?? "Lessons", words: text ? text.split(/\s+/).length : 0 };
    })
    .filter((l) => l.words > 0);

  const ready = isQuestionGenerationConfigured();
  const quizList = (quizzes ?? []).map((q) => ({ id: q.id as string, title: q.title as string }));

  return (
    <main className="container max-w-3xl space-y-6 py-10">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}/manage/assessments`} className="text-sm text-muted-foreground hover:underline">
          ← Quizzes
        </Link>
        <h1 className="font-display text-3xl font-bold">Generate questions from your notes</h1>
        <p className="text-muted-foreground">
          Choose lessons and AI writes multiple-choice and essay questions from their text. You review and edit every
          question before it goes into a quiz.
        </p>
      </div>

      {!ready ? (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          AI isn&apos;t set up for this LMS yet (ANTHROPIC_API_KEY). Ask your administrator to add it.
        </p>
      ) : choices.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          No lessons with text yet. Write lessons or{" "}
          <Link href={`/learn/${course.id}/manage/import`} className="font-medium text-primary hover:underline">
            import your lecture note
          </Link>{" "}
          first.
        </p>
      ) : (
        <GenerateQuestions
          courseId={course.id}
          lessons={choices}
          quizzes={quizList}
          defaultQuiz={quiz && quizList.some((q) => q.id === quiz) ? quiz : null}
        />
      )}
    </main>
  );
}
