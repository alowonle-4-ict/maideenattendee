import type { Metadata } from "next";
import Link from "next/link";

import { ANNOUNCEMENT_COLUMNS, AnnouncementCard, type Announcement } from "@/components/announcement-card";
import { loadCourse } from "@/lib/courses";

export const metadata: Metadata = { title: "Announcements" };

type Params = { params: Promise<{ courseId: string }> };

export default async function AnnouncementsPage({ params }: Params) {
  const { courseId } = await params;
  const { supabase, course, canManage } = await loadCourse(courseId);

  // RLS returns announcements only to people who can view the course.
  const { data } = await supabase
    .schema("lms")
    .from("announcements")
    .select(ANNOUNCEMENT_COLUMNS)
    .eq("course_id", courseId)
    .order("is_pinned", { ascending: false })
    .order("created_at", { ascending: false });
  const announcements = (data ?? []) as Announcement[];
  const now = Date.now();

  return (
    <main className="container max-w-3xl space-y-6 py-10">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}`} className="text-sm text-muted-foreground hover:underline">
          ← {course.code}
        </Link>
        <h1 className="font-display text-3xl font-bold">Announcements</h1>
        <p className="text-muted-foreground">{course.title}</p>
        {canManage ? (
          <Link href={`/learn/${course.id}/manage/announcements`} className="inline-block pt-1 text-sm font-medium text-primary hover:underline">
            Post or edit announcements →
          </Link>
        ) : null}
      </div>
      {announcements.length === 0 ? (
        <p className="rounded-lg border p-5 text-sm text-muted-foreground">No announcements yet.</p>
      ) : (
        <div className="space-y-3">
          {announcements.map((a) => (
            <AnnouncementCard key={a.id} announcement={a} now={now} />
          ))}
        </div>
      )}
    </main>
  );
}
