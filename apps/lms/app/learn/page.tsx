import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";

import { signOut } from "../login/actions";

export const metadata: Metadata = { title: "My courses" };

type CourseRow = { id: string; code: string; title: string; description: string | null };

export default async function LearnPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/learn");

  // Enrollment is maideenattendee's own course registration, read through its RLS:
  // students see their registrations, lecturers see the courses they are assigned to.
  const [{ data: registrations }, { data: teaching }] = await Promise.all([
    supabase
      .from("course_registrations")
      .select("course:courses(id, code, title, description)")
      .eq("student_id", user.id)
      .eq("status", "registered"),
    supabase
      .from("course_lecturers")
      .select("course:courses(id, code, title, description)")
      .eq("lecturer_id", user.id),
  ]);

  const toCourses = (rows: { course: unknown }[] | null) =>
    (rows ?? []).map((row) => row.course as CourseRow | null).filter((c): c is CourseRow => !!c);

  const enrolled = toCourses(registrations);
  const taught = toCourses(teaching);

  return (
    <main className="container space-y-10 py-10">
      <header className="flex items-center justify-between gap-4">
        <h1 className="font-display text-3xl font-bold">My courses</h1>
        <form action={signOut}>
          <button type="submit" className="text-sm text-muted-foreground hover:underline">
            Sign out
          </button>
        </form>
      </header>

      {taught.length > 0 ? <CourseGrid heading="Teaching" courses={taught} /> : null}
      <CourseGrid
        heading="Learning"
        courses={enrolled}
        empty="You are not enrolled in any course yet. Your lecturer or administrator can add you."
      />
    </main>
  );
}

function CourseGrid({
  heading,
  courses,
  empty,
}: {
  heading: string;
  courses: CourseRow[];
  empty?: string;
}) {
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">{heading}</h2>
      {courses.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((course) => (
            <li key={course.id}>
              <Link
                href={`/learn/${course.id}`}
                className="block h-full rounded-xl border bg-card p-5 shadow-sm transition hover:border-primary/40 hover:shadow"
              >
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {course.code}
                </p>
                <p className="mt-1 font-semibold">{course.title}</p>
                {course.description ? (
                  <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">
                    {course.description}
                  </p>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
