import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { RESOURCE_BUCKET } from "@/lib/lesson-resources";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Downloads a lesson file. The row is read as the signed-in user, so lms RLS
// allows it only when they can see the lesson; then a one-minute signed link
// to the private bucket is issued.
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ courseId: string; lessonId: string; resourceId: string }> }
) {
  const { courseId, lessonId, resourceId } = await params;
  const ids = z
    .object({ courseId: z.string().uuid(), lessonId: z.string().uuid(), resourceId: z.string().uuid() })
    .safeParse({ courseId, lessonId, resourceId });
  if (!ids.success) return new NextResponse("Not found", { status: 404 });

  const supabase = await createClient();
  const { data: file } = await supabase
    .schema("lms")
    .from("lesson_resources")
    .select("storage_path, file_name")
    .eq("id", resourceId)
    .eq("lesson_id", lessonId)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!file) return new NextResponse("Not found", { status: 404 });

  const { data } = await createAdminClient()
    .storage.from(RESOURCE_BUCKET)
    .createSignedUrl(file.storage_path as string, 60, { download: file.file_name as string });
  if (!data?.signedUrl) return new NextResponse("File not available", { status: 404 });
  return NextResponse.redirect(data.signedUrl, { headers: { "Cache-Control": "private, no-store" } });
}
