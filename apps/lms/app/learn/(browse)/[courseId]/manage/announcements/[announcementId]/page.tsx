import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { loadCourse } from "@/lib/courses";

import { AnnouncementForm } from "../forms";

export const metadata: Metadata = { title: "Edit announcement" };

type Params = { params: Promise<{ courseId: string; announcementId: string }> };

export default async function EditAnnouncementPage({ params }: Params) {
  const { courseId, announcementId } = await params;
  const { supabase, course, canManage } = await loadCourse(courseId);
  if (!canManage || !/^[0-9a-f-]{36}$/i.test(announcementId)) notFound();

  const { data: a } = await supabase
    .schema("lms")
    .from("announcements")
    .select("id, title, body, is_pinned")
    .eq("id", announcementId)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!a) notFound();

  return (
    <main className="container max-w-3xl space-y-6 py-10">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}/manage/announcements`} className="text-sm text-muted-foreground hover:underline">
          ← Announcements
        </Link>
        <h1 className="font-display text-3xl font-bold">Edit announcement</h1>
      </div>
      <section className="rounded-xl border bg-card p-5">
        <AnnouncementForm
          courseId={course.id}
          announcement={{ id: a.id as string, title: a.title as string, body: (a.body as string) ?? "", isPinned: Boolean(a.is_pinned) }}
        />
      </section>
    </main>
  );
}
