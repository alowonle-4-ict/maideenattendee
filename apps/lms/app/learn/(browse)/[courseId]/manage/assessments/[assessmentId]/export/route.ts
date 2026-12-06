import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { quizCsv, quizFileName } from "@/lib/quiz-export";
import { loadQuizForExport } from "@/lib/quiz-export-load";

// The quiz's questions, options, answers, marks and marking guides as CSV.
// Course managers only: it contains the answer key.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ courseId: string; assessmentId: string }> }) {
  const { courseId, assessmentId } = await params;
  const ids = z.object({ courseId: z.string().uuid(), assessmentId: z.string().uuid() }).safeParse({ courseId, assessmentId });
  if (!ids.success) return new NextResponse("Not found", { status: 404 });

  const quiz = await loadQuizForExport(courseId, assessmentId);
  if (!quiz) return new NextResponse("Not found", { status: 404 });

  return new NextResponse(quizCsv(quiz.questions), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${quizFileName(quiz.course.code, quiz.assessment.title, "csv")}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
