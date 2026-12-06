import { Lock, Search } from "lucide-react";
import Link from "next/link";

import { CatalogueCard, CourseCard } from "@/components/course-card";
import { SiteHeader } from "@/components/site-header";
import { loadCatalogue, type CatalogueCourse } from "@/lib/catalogue";
import { loadCourseCards } from "@/lib/course-cards";
import { isSupabaseConfigured } from "@/lib/env";
import { loadMyCourseIds } from "@/lib/my-access";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ q?: string }> };

/** A Udemy-style row: scrolls sideways on phones, a grid on wide screens. */
function CourseRow({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <div>
        <h2 className="font-display text-2xl font-bold">{title}</h2>
        {subtitle ? <p className="text-sm text-muted-foreground">{subtitle}</p> : null}
      </div>
      <div className="scrollbar-thin -mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {children}
      </div>
    </section>
  );
}

const cell = "w-64 shrink-0 snap-start sm:w-auto";

function matches(course: CatalogueCourse, q: string) {
  const text = `${course.code} ${course.title} ${course.summary ?? ""} ${course.lecturers.join(" ")} ${course.institutionName}`;
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => text.toLowerCase().includes(word));
}

export default async function HomePage({ searchParams }: Props) {
  const { q = "" } = await searchParams;
  const query = q.trim().slice(0, 100);

  const configured = isSupabaseConfigured();
  const supabase = configured ? await createClient() : null;
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  const [catalogue, mine, cards] = await Promise.all([
    configured ? loadCatalogue() : Promise.resolve([] as CatalogueCourse[]),
    supabase && user ? loadMyCourseIds(supabase, user.id) : Promise.resolve(null),
    supabase && user ? loadCourseCards(supabase, user.id) : Promise.resolve(null),
  ]);

  const badge = (id: string) => (mine?.teaching.has(id) ? "Teaching" : mine?.enrolled.has(id) ? "Enrolled" : null);

  // Group by institution, the user's own institution first.
  const groups = new Map<string, { name: string; courses: CatalogueCourse[] }>();
  for (const course of catalogue) {
    const group = groups.get(course.institutionId) ?? { name: course.institutionName, courses: [] };
    group.courses.push(course);
    groups.set(course.institutionId, group);
  }
  const ordered = [...groups.entries()].sort(([a], [b]) =>
    a === mine?.institutionId ? -1 : b === mine?.institutionId ? 1 : 0
  );
  const results = query ? catalogue.filter((c) => matches(c, query)) : [];
  const learning = cards?.learning ?? [];

  return (
    <>
      <SiteHeader />

      {/* Hero banner */}
      <section className="bg-gradient-to-br from-slate-900 via-indigo-950 to-sky-900 text-white">
        <div className="container grid gap-8 py-12 md:grid-cols-[1.2fr_1fr] md:items-center md:py-16">
          <div className="space-y-5">
            <h1 className="font-display text-4xl font-bold leading-tight sm:text-5xl">
              {mine?.firstName ? `Welcome back, ${mine.firstName}` : "Learn from your lecturers, anywhere"}
            </h1>
            <p className="max-w-xl text-lg text-slate-200">
              Video lessons, readings, quizzes, hands-on coding and live classes, all in one place. Browse the courses
              below; lessons open once you&apos;re enrolled.
            </p>
            <form action="/" className="flex max-w-xl overflow-hidden rounded-full bg-white shadow-lg">
              <label htmlFor="q" className="sr-only">
                Search courses
              </label>
              <input
                id="q"
                name="q"
                defaultValue={query}
                placeholder="Search for a course, code or lecturer"
                className="min-w-0 flex-1 bg-transparent px-5 py-3 text-sm text-slate-900 outline-none placeholder:text-slate-500"
              />
              <button type="submit" className="flex items-center gap-2 bg-primary px-5 text-sm font-bold text-primary-foreground">
                <Search className="h-4 w-4" aria-hidden />
                <span className="hidden sm:inline">Search</span>
              </button>
            </form>
            {!user ? (
              <p className="text-sm text-slate-300">
                Already a student?{" "}
                <Link href="/login" className="font-semibold text-sky-300 hover:underline">
                  Sign in
                </Link>{" "}
                with your MaideenAttendee account.
              </p>
            ) : null}
          </div>
          <div className="hidden rounded-2xl bg-white/10 p-6 backdrop-blur md:block">
            <div className="flex items-start gap-3">
              <Lock className="mt-0.5 h-5 w-5 shrink-0 text-sky-300" aria-hidden />
              <p className="text-sm text-slate-200">
                Anyone can see what a course covers. Only students enrolled in a course, and its lecturers, can open
                its lessons, quizzes and live classes. Your institution enrols you through MaideenAttendee.
              </p>
            </div>
          </div>
        </div>
      </section>

      <main className="container space-y-12 py-10">
        {query ? (
          <CourseRow
            title={`${results.length} result${results.length === 1 ? "" : "s"} for “${query}”`}
            subtitle={results.length ? undefined : "Try a course code, a title or a lecturer's name."}
          >
            {results.map((course) => (
              <div key={course.id} className={cell}>
                <CatalogueCard course={course} badge={badge(course.id)} />
              </div>
            ))}
          </CourseRow>
        ) : null}

        {!query && learning.length ? (
          <CourseRow title="Let's continue learning">
            {learning.slice(0, 10).map((course) => (
              <div key={course.id} className={cell}>
                <CourseCard course={course} mode="learning" />
              </div>
            ))}
          </CourseRow>
        ) : null}

        {!query
          ? ordered.map(([institutionId, group]) => (
              <CourseRow
                key={institutionId}
                title={institutionId === mine?.institutionId ? `Courses at ${group.name}` : `Courses from ${group.name}`}
                subtitle={`${group.courses.length} course${group.courses.length === 1 ? "" : "s"}`}
              >
                {group.courses.map((course) => (
                  <div key={course.id} className={cell}>
                    <CatalogueCard course={course} badge={badge(course.id)} />
                  </div>
                ))}
              </CourseRow>
            ))
          : null}

        {!query && catalogue.length === 0 ? (
          <div className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">
            No courses are published yet. Lecturers can publish a course from its Manage page.
          </div>
        ) : null}
      </main>
    </>
  );
}
