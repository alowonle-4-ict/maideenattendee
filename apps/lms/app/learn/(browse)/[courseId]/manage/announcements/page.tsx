import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ANNOUNCEMENT_COLUMNS, AnnouncementCard, type Announcement } from "@/components/announcement-card";
import { ConfirmButton } from "@/components/confirm-button";
import { loadCourse } from "@/lib/courses";
import { emailConfigured } from "@/lib/email";

import { deleteAnnouncement, setPinned } from "./actions";
import { AnnouncementForm } from "./forms";

export const metadata: Metadata = { title: "Announcements" };

type Params = { params: Promise<{ courseId: string }> };

const smallButton = "rounded-md border px-2 py-1 text-xs hover:bg-muted";

export default async function ManageAnnouncementsPage({ params }: Params) {
  const { courseId } = await params;
  const { supabase, course, canManage } = await loadCourse(courseId);
  if (!canManage) notFound();

  const { data } = await supabase
    .schema("lms")
    .from("announcements")
    .select(`${ANNOUNCEMENT_COLUMNS}, emailed_count`)
    .eq("course_id", courseId)
    .order("is_pinned", { ascending: false })
    .order("created_at", { ascending: false });
  const announcements = (data ?? []) as unknown as (Announcement & { emailed_count: number | null })[];
  const now = Date.now();

  return (
    <main className="container max-w-3xl space-y-8 py-10">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}/manage`} className="text-sm text-muted-foreground hover:underline">
          ← Manage {course.code}
        </Link>
        <h1 className="font-display text-3xl font-bold">Announcements</h1>
        <p className="text-muted-foreground">
          Post news and reminders for everyone enrolled in {course.code}. They appear on the course page, newest first, with pinned ones on top.
        </p>
      </div>

      <section className="space-y-3 rounded-xl border bg-card p-5">
        <h2 className="font-semibold">New announcement</h2>
        <AnnouncementForm courseId={course.id} canEmail={emailConfigured()} />
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Posted ({announcements.length})</h2>
        {announcements.length === 0 ? (
          <p className="rounded-lg border p-5 text-sm text-muted-foreground">No announcements yet.</p>
        ) : (
          announcements.map((a) => (
            <AnnouncementCard key={a.id} announcement={a} now={now}>
              <div className="flex flex-wrap items-center gap-1.5">
                <Link href={`/learn/${course.id}/manage/announcements/${a.id}`} className={smallButton}>
                  Edit
                </Link>
                <form action={setPinned}>
                  <input type="hidden" name="courseId" value={course.id} />
                  <input type="hidden" name="announcementId" value={a.id} />
                  <input type="hidden" name="pinned" value={a.is_pinned ? "false" : "true"} />
                  <button type="submit" className={smallButton}>
                    {a.is_pinned ? "Unpin" : "Pin"}
                  </button>
                </form>
                <form action={deleteAnnouncement}>
                  <input type="hidden" name="courseId" value={course.id} />
                  <input type="hidden" name="announcementId" value={a.id} />
                  <ConfirmButton message={`Delete "${a.title}"? Students will no longer see it.`} className={`${smallButton} text-destructive`}>
                    Delete
                  </ConfirmButton>
                </form>
                {a.emailed_count !== null ? (
                  <span className="text-xs text-muted-foreground">
                    Emailed to {a.emailed_count} student{a.emailed_count === 1 ? "" : "s"}
                  </span>
                ) : null}
              </div>
            </AnnouncementCard>
          ))
        )}
      </section>
    </main>
  );
}
