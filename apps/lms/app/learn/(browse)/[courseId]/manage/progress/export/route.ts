import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { loadProgressReport } from "@/lib/progress-report";
import { attentionCsv } from "@/lib/progress-report-calc";
import { createClient } from "@/lib/supabase/server";

// Students needing attention, with the reasons, as CSV. Course staff only.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  if (!z.string().uuid().safeParse(courseId).success) return new NextResponse("Not found", { status: 404 });

  const supabase = await createClient();
  const [{ data: canManage }, { data: course }] = await Promise.all([
    supabase.schema("lms").rpc("can_manage_course", { p_course_id: courseId }),
    supabase.from("courses").select("code").eq("id", courseId).maybeSingle(),
  ]);
  if (!canManage || !course) return new NextResponse("Not found", { status: 404 });

  const report = await loadProgressReport(courseId);
  const name = `${String(course.code).replace(/[^A-Za-z0-9_-]+/g, "") || "course"}-needs-attention.csv`;
  return new NextResponse(attentionCsv(report.attention), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
