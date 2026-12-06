import { randomUUID } from "node:crypto";

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Image upload for the lesson editor (TinyMCE posts here). Only users who
// manage the course may upload; files go to the public lms-lesson-media
// bucket under <institution>/<course>/ and the editor gets the public URL.

const TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};
const MAX_BYTES = 5 * 1024 * 1024;

const fail = (message: string, status = 400) => NextResponse.json({ error: { message } }, { status });

export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null);
  if (!form) return fail("Upload an image.");
  const courseId = z.string().uuid().safeParse(form.get("courseId"));
  const file = form.get("file");
  if (!courseId.success) return fail("Missing course.");
  if (!(file instanceof File)) return fail("Upload an image.");
  const ext = TYPES[file.type];
  if (!ext) return fail("Only PNG, JPEG, GIF or WebP images can be added.");
  if (file.size > MAX_BYTES) return fail("Images must be 5 MB or smaller.");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail("Please sign in again.", 401);
  const { data: canManage } = await supabase.schema("lms").rpc("can_manage_course", { p_course_id: courseId.data });
  if (!canManage) return fail("You can't add images to this course.", 403);

  const admin = createAdminClient();
  const { data: course } = await admin.from("courses").select("institution_id").eq("id", courseId.data).maybeSingle();
  if (!course) return fail("Course not found.", 404);

  const path = `${course.institution_id}/${courseId.data}/${randomUUID()}.${ext}`;
  const { error } = await admin.storage.from("lms-lesson-media").upload(path, Buffer.from(await file.arrayBuffer()), {
    contentType: file.type,
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) return fail("Couldn't upload the image. Please try again.", 500);

  const { data } = admin.storage.from("lms-lesson-media").getPublicUrl(path);
  // TinyMCE's upload handler expects { location }.
  return NextResponse.json({ location: data.publicUrl });
}
