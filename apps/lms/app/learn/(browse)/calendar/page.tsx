import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { LmsNotEnabled } from "@/components/lms-not-enabled";
import { getLmsAccess } from "@/lib/access";
import {
  KIND_LABEL,
  eventPath,
  groupByDay,
  lagosDay,
  lagosTime,
  monthGrid,
  monthKey,
  monthRange,
  parseMonth,
  shiftMonth,
  type CalendarEvent,
  type CalendarKind,
} from "@/lib/calendar";
import { createClient } from "@/lib/supabase/server";

import { SubscribePanel } from "./subscribe-panel";

export const metadata: Metadata = { title: "Calendar" };

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const CELL_LIMIT = 3;

const KIND_CLASS: Record<CalendarKind, string> = {
  assignment_due: "bg-destructive/10 text-destructive",
  quiz_opens: "bg-primary/10 text-primary",
  quiz_closes: "bg-primary/10 text-primary",
  live_class: "bg-success/10 text-success",
};

const monthName = (year: number, month: number) =>
  new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, 1)));
const dayName = (day: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

/** Every dated item in the user's courses, a month at a time. */
export default async function CalendarPage({ searchParams }: { searchParams?: Promise<{ m?: string }> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/learn/calendar");
  const access = await getLmsAccess(supabase, user.id);
  if (!access.enabled) {
    return <LmsNotEnabled institutionName={access.institutionName} isAdmin={access.role === "institution_admin"} />;
  }

  const { m } = (await searchParams) ?? {};
  const { year, month } = parseMonth(m);
  const { from, to } = monthRange(year, month);
  const lms = supabase.schema("lms");
  // The calendar function and RLS limit everything to the user's own courses and work.
  const [{ data: rows }, { data: submissions }, { data: attempts }] = await Promise.all([
    lms.rpc("calendar_events", { p_from: from, p_to: to }),
    lms.from("assignment_submissions").select("assignment_id").eq("student_id", user.id),
    lms.from("attempts").select("assessment_id").eq("student_id", user.id).neq("status", "in_progress"),
  ]);
  const events = (rows ?? []) as CalendarEvent[];
  const done = new Set<string>([
    ...(submissions ?? []).map((s) => s.assignment_id as string),
    ...(attempts ?? []).map((a) => a.assessment_id as string),
  ]);
  const isDone = (e: CalendarEvent) => e.kind !== "live_class" && e.kind !== "quiz_opens" && done.has(e.item_id);
  const byDay = groupByDay(events);
  const today = lagosDay(new Date().toISOString());
  const thisMonth = monthKey(year, month);
  const prev = shiftMonth(year, month, -1);
  const next = shiftMonth(year, month, 1);

  const chip = (e: CalendarEvent, compact: boolean) => (
    <Link
      key={`${e.kind}-${e.item_id}`}
      href={eventPath(e)}
      title={`${KIND_LABEL[e.kind]}: ${e.title} (${e.course_code}) at ${lagosTime(e.starts_at)}`}
      className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-xs hover:opacity-80 ${KIND_CLASS[e.kind]} ${isDone(e) ? "opacity-60" : ""}`}
    >
      {isDone(e) ? <Check className="h-3 w-3 shrink-0" aria-label="Done" /> : null}
      <span className="shrink-0 font-semibold tabular-nums">{lagosTime(e.starts_at)}</span>
      <span className="min-w-0 truncate">
        {compact ? e.title : `${KIND_LABEL[e.kind]}: ${e.title}`}
        {compact ? null : <span className="opacity-75"> · {e.course_code}</span>}
      </span>
    </Link>
  );

  return (
    <>
      <section className="bg-slate-900 text-white">
        <div className="container flex flex-wrap items-end justify-between gap-4 py-10">
          <div>
            <h1 className="font-display text-3xl font-bold sm:text-4xl">Calendar</h1>
            <p className="mt-2 text-slate-300">Due dates, quizzes and live classes across your courses. Times are West Africa Time.</p>
          </div>
        </div>
      </section>

      <main className="container space-y-6 py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-2xl font-bold">{monthName(year, month)}</h2>
          <nav className="flex items-center gap-2" aria-label="Change month">
            <Link href={`?m=${monthKey(prev.year, prev.month)}`} className="rounded-md border p-2 hover:bg-muted" aria-label="Previous month">
              <ChevronLeft className="h-4 w-4" />
            </Link>
            <Link href="/learn/calendar" className="rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted">
              Today
            </Link>
            <Link href={`?m=${monthKey(next.year, next.month)}`} className="rounded-md border p-2 hover:bg-muted" aria-label="Next month">
              <ChevronRight className="h-4 w-4" />
            </Link>
          </nav>
        </div>

        <div className="flex flex-wrap gap-3 text-xs">
          <span className={`rounded-md px-2 py-1 ${KIND_CLASS.assignment_due}`}>Assignment due</span>
          <span className={`rounded-md px-2 py-1 ${KIND_CLASS.quiz_closes}`}>Quiz opens / closes</span>
          <span className={`rounded-md px-2 py-1 ${KIND_CLASS.live_class}`}>Live class</span>
        </div>

        {/* Month grid on wider screens. */}
        <div className="hidden overflow-hidden rounded-xl border md:block">
          <div className="grid grid-cols-7 border-b bg-muted/40 text-xs font-semibold text-muted-foreground">
            {WEEKDAYS.map((d) => (
              <div key={d} className="px-2 py-2">
                {d}
              </div>
            ))}
          </div>
          {monthGrid(year, month).map((week) => (
            <div key={week[0]} className="grid grid-cols-7 border-b last:border-b-0">
              {week.map((day) => {
                const items = byDay.get(day) ?? [];
                const outside = !day.startsWith(thisMonth);
                return (
                  <div key={day} className={`min-h-28 space-y-1 border-r p-1.5 last:border-r-0 ${outside ? "bg-muted/30" : ""}`}>
                    <div
                      className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${
                        day === today ? "bg-primary font-bold text-primary-foreground" : outside ? "text-muted-foreground" : "font-medium"
                      }`}
                    >
                      {Number(day.slice(8))}
                    </div>
                    {outside ? null : items.slice(0, CELL_LIMIT).map((e) => chip(e, true))}
                    {!outside && items.length > CELL_LIMIT ? (
                      <p className="px-2 text-xs text-muted-foreground">+{items.length - CELL_LIMIT} more</p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        {/* Day-by-day list on phones (and the empty-month note everywhere). */}
        <div className={byDay.size ? "space-y-4 md:hidden" : "space-y-4"}>
          {byDay.size ? (
            [...byDay.entries()].map(([day, items]) => (
              <section key={day} className="space-y-2">
                <h3 className={`text-sm font-bold ${day === today ? "text-primary" : ""}`}>
                  {dayName(day)}
                  {day === today ? " · Today" : ""}
                </h3>
                <div className="space-y-1.5">{items.map((e) => chip(e, false))}</div>
              </section>
            ))
          ) : (
            <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Nothing scheduled in {monthName(year, month)}.</p>
          )}
        </div>

        {[...byDay.values()].some((items) => items.length > CELL_LIMIT) ? (
          <div className="hidden space-y-4 md:block">
            {[...byDay.entries()]
              .filter(([, items]) => items.length > CELL_LIMIT)
              .map(([day, items]) => (
                <section key={day} className="space-y-2">
                  <h3 className="text-sm font-bold">{dayName(day)}</h3>
                  <div className="grid gap-1.5 sm:grid-cols-2">{items.map((e) => chip(e, false))}</div>
                </section>
              ))}
          </div>
        ) : null}

        <SubscribePanel />
      </main>
    </>
  );
}
