import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { rosterCsv } from "@/lib/roster-csv";
import { loadRoster } from "@/lib/roster";
import { createClient } from "@/lib/supabase/server";

// CSV download of the course roster with progress. Course staff only.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  if (!z.string().uuid().safeParse(courseId).success) return new NextResponse("Not found", { status: 404 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Sign in first", { status: 401 });

  const [{ data: canManage }, { data: course }] = await Promise.all([
    supabase.schema("lms").rpc("can_manage_course", { p_course_id: courseId }),
    supabase.from("courses").select("code").eq("id", courseId).maybeSingle(),
  ]);
  if (!canManage || !course) return new NextResponse("Not found", { status: 404 });

  const csv = rosterCsv(await loadRoster(courseId));
  const name = `${String(course.code).replace(/[^A-Za-z0-9_-]+/g, "") || "course"}-students.csv`;
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
