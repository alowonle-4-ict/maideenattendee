import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { courseCreatorMode, institutionLecturers } from "@/lib/course-create";
import { createClient } from "@/lib/supabase/server";

import { NewCourseForm } from "./new-course-form";

export const metadata: Metadata = { title: "New course" };

export default async function NewCoursePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/learn/new-course");

  const creator = await courseCreatorMode(supabase, user.id);
  if (!creator) notFound();
  const lecturers = creator.mode === "admin" ? await institutionLecturers(creator.institutionId) : null;

  return (
    <main className="container max-w-2xl space-y-6 py-10">
      <Link href="/learn" className="text-sm text-muted-foreground hover:underline">
        ← My learning
      </Link>
      <header className="space-y-1">
        <h1 className="font-display text-3xl font-bold">New course</h1>
        <p className="text-muted-foreground">
          {creator.mode === "admin"
            ? "The course is added to your institution in MaideenAttendee too, so attendance and enrolment work as usual. Register students there."
            : "The course is added to your MaideenAttendee workspace too, and you're its lecturer. Upload your students there."}{" "}
          Next you&apos;ll add lessons and publish it.
        </p>
      </header>
      <div className="rounded-xl border bg-card p-6">
        <NewCourseForm lecturers={lecturers} />
      </div>
    </main>
  );
}
