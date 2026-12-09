import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { RecentBadges } from "@/components/badge-list";
import { CourseCard } from "@/components/course-card";
import { DueSoonPanel } from "@/components/due-soon-panel";
import { LmsNotEnabled } from "@/components/lms-not-enabled";
import { getLmsAccess } from "@/lib/access";
import { loadCourseCards } from "@/lib/course-cards";
import { courseCreatorMode } from "@/lib/course-create";
import { loadDueSoon } from "@/lib/due-soon";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "My learning" };

export default async function LearnPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/learn");

  const access = await getLmsAccess(supabase, user.id);
  if (!access.enabled) {
    return <LmsNotEnabled institutionName={access.institutionName} isAdmin={access.role === "institution_admin"} />;
  }

  // Enrollment is MaideenAttendee's own course registration; teaching is its
  // lecturer assignment. RLS limits both to what this user may see.
  const [{ learning, teaching }, creator] = await Promise.all([
    loadCourseCards(supabase, user.id),
    courseCreatorMode(supabase, user.id),
  ]);
  const [due, { data: badgeRows }] = await Promise.all([
    loadDueSoon(supabase, user.id, learning),
    // Badges are stored when the student opens a course; RLS returns only their own here (we filter to be sure).
    supabase.schema("lms").from("badges_earned").select("course_id, badge_key, title, earned_at").eq("user_id", user.id).order("earned_at", { ascending: false }).limit(8),
  ]);
  const codeOf = new Map(learning.map((c) => [c.id, c.code]));
  const recentBadges = (badgeRows ?? [])
    .filter((b) => codeOf.has(b.course_id as string))
    .map((b) => ({
      key: b.badge_key as string,
      title: b.title as string,
      earnedAt: b.earned_at as string,
      courseId: b.course_id as string,
      courseCode: codeOf.get(b.course_id as string) as string,
    }));

  return (
    <>
      <section className="bg-slate-900 text-white">
        <div className="container flex flex-wrap items-end justify-between gap-4 py-10">
          <div>
          <h1 className="font-display text-3xl font-bold sm:text-4xl">My learning</h1>
          <p className="mt-2 text-slate-300">
            {teaching.length > 0
              ? "Courses you teach and courses you're enrolled in."
              : "Pick up where you left off."}
          </p>
          </div>
          {creator ? (
            <Link
              href="/learn/new-course"
              className="rounded-md bg-white px-4 py-2 text-sm font-bold text-slate-900 hover:bg-slate-100"
            >
              + New course
            </Link>
          ) : null}
        </div>
      </section>

      <main className="container space-y-12 py-10">
        <DueSoonPanel items={due} showCourse />
        <RecentBadges badges={recentBadges} />
        {teaching.length > 0 ? (
          <CourseGrid heading="Teaching" mode="teaching" courses={teaching} />
        ) : null}
        <CourseGrid
          heading={teaching.length > 0 ? "Learning" : "All courses"}
          mode="learning"
          courses={learning}
          empty="You're not enrolled in any course yet. Your lecturer or institution adds you to courses in MaideenAttendee."
        />
      </main>
    </>
  );
}

function CourseGrid({
  heading,
  mode,
  courses,
  empty,
}: {
  heading: string;
  mode: "learning" | "teaching";
  courses: Awaited<ReturnType<typeof loadCourseCards>>["learning"];
  empty?: string;
}) {
  return (
    <section className="space-y-5">
      <h2 className="font-display text-2xl font-bold">{heading}</h2>
      {courses.length === 0 ? (
        <p className="max-w-xl text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {courses.map((course) => (
            <CourseCard key={course.id} course={course} mode={mode} />
          ))}
        </div>
      )}
    </section>
  );
}
