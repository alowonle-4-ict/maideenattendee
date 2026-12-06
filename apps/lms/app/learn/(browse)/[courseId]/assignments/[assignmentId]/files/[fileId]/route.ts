import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { ASSIGNMENT_BUCKET } from "@/lib/assignment-files";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Downloads a submitted file. The row is read as the signed-in user, so lms
// RLS allows only the student who submitted it and course staff; then a
// one-minute signed link to the private bucket is issued.
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ courseId: string; assignmentId: string; fileId: string }> }
) {
  const { courseId, fileId } = await params;
  const ids = z.object({ courseId: z.string().uuid(), fileId: z.string().uuid() }).safeParse({ courseId, fileId });
  if (!ids.success) return new NextResponse("Not found", { status: 404 });

  const supabase = await createClient();
  const { data: file } = await supabase
    .schema("lms")
    .from("assignment_files")
    .select("storage_path, file_name, course_id")
    .eq("id", fileId)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!file) return new NextResponse("Not found", { status: 404 });

  const { data } = await createAdminClient()
    .storage.from(ASSIGNMENT_BUCKET)
    .createSignedUrl(file.storage_path as string, 60, { download: file.file_name as string });
  if (!data?.signedUrl) return new NextResponse("File not available", { status: 404 });
  return NextResponse.redirect(data.signedUrl, { headers: { "Cache-Control": "private, no-store" } });
}
