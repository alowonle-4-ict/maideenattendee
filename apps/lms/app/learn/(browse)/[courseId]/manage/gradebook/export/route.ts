import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { loadGradebook } from "@/lib/gradebook";
import { gradebookCsv } from "@/lib/gradebook-export";
import { createClient } from "@/lib/supabase/server";

// The whole gradebook as CSV. Course staff only.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  if (!z.string().uuid().safeParse(courseId).success) return new NextResponse("Not found", { status: 404 });

  const supabase = await createClient();
  const [{ data: canManage }, { data: course }] = await Promise.all([
    supabase.schema("lms").rpc("can_manage_course", { p_course_id: courseId }),
    supabase.from("courses").select("code").eq("id", courseId).maybeSingle(),
  ]);
  if (!canManage || !course) return new NextResponse("Not found", { status: 404 });

  const book = await loadGradebook(courseId);
  const name = `${String(course.code).replace(/[^A-Za-z0-9_-]+/g, "") || "course"}-gradebook.csv`;
  return new NextResponse(gradebookCsv(book.items, book.weights, book.students), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
