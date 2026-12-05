import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { loadCourse } from "@/lib/courses";
import { liveState } from "@/lib/live-utils";

import { recordLiveAttendance } from "./actions";
import { RecordingForm, ScheduleLiveForm } from "./forms";

export const metadata: Metadata = { title: "Live classes" };

type Params = { params: Promise<{ courseId: string }> };

const when = new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" });

export default async function ManageLivePage({ params }: Params) {
  const { courseId } = await params;
  const { supabase, course, canManage } = await loadCourse(courseId);
  if (!canManage) notFound();

  // Managers can read every live session and participant row under lms RLS,
  // and the matching attendee sessions under attendee RLS.
  const { data: sessions } = await supabase
    .schema("lms")
    .from("live_sessions")
    .select("id, title, provider, starts_at, duration_minutes, join_url, recording_youtube_id, attendance_session_id, live_participants(count)")
    .eq("course_id", courseId)
    .order("starts_at", { ascending: false });

  const attendanceIds = (sessions ?? []).map((s) => s.attendance_session_id as string | null).filter(Boolean) as string[];
  const { data: attendance } = attendanceIds.length
    ? await supabase.from("attendance_sessions").select("id, status").in("id", attendanceIds)
    : { data: [] };
  const statusById = new Map((attendance ?? []).map((a) => [a.id as string, a.status as string]));

  return (
    <main className="container max-w-3xl space-y-10 py-10">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}/manage`} className="text-sm text-muted-foreground hover:underline">
          ← Manage {course.code}
        </Link>
        <h1 className="font-display text-3xl font-bold">Live classes</h1>
        <p className="text-muted-foreground">
          Schedule a Zoom or Google Meet class. Students join from the course page; after the class, record attendance
          and everyone who joined is marked in MaideenAttendee (late if they joined after your late threshold).
        </p>
      </div>

      <section className="space-y-3 rounded-xl border bg-card p-5">
        <h2 className="font-semibold">Schedule a class</h2>
        <ScheduleLiveForm courseId={course.id} />
      </section>

      <section className="space-y-4">
        <h2 className="font-semibold">Classes</h2>
        {(sessions ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">No live classes yet.</p>
        ) : (
          <ul className="space-y-3">
            {(sessions ?? []).map((s) => {
              const state = liveState(s.starts_at as string, s.duration_minutes as number);
              const joined = (s.live_participants as unknown as { count: number }[])?.[0]?.count ?? 0;
              const attendanceStatus = s.attendance_session_id ? statusById.get(s.attendance_session_id as string) : null;
              const recorded = attendanceStatus === "closed";
              return (
                <li key={s.id as string} className="space-y-3 rounded-xl border bg-card p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-medium">{s.title as string}</p>
                      <p className="text-xs text-muted-foreground">
                        {when.format(new Date(s.starts_at as string))} · {s.duration_minutes as number} min ·{" "}
                        {s.provider === "zoom" ? "Zoom" : "Google Meet"}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        state === "joinable" ? "bg-success/15 text-success" : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {state === "upcoming" ? "Upcoming" : state === "joinable" ? "Live now" : "Ended"}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-sm">
                    <a href={s.join_url as string} target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline">
                      Open meeting ↗
                    </a>
                    <span className="text-muted-foreground">
                      {joined} student{joined === 1 ? "" : "s"} joined through the LMS
                    </span>
                    {state !== "upcoming" ? (
                      <form action={recordLiveAttendance}>
                        <input type="hidden" name="courseId" value={course.id} />
                        <input type="hidden" name="liveId" value={s.id as string} />
                        <button
                          type="submit"
                          className="rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted"
                        >
                          {recorded ? "Record again (adds late joiners)" : "Record attendance"}
                        </button>
                      </form>
                    ) : null}
                    {recorded ? <span className="text-xs text-success">✓ Attendance recorded</span> : null}
                  </div>

                  {state === "ended" ? (
                    <RecordingForm
                      courseId={course.id}
                      liveId={s.id as string}
                      current={s.recording_youtube_id ? `https://youtu.be/${s.recording_youtube_id}` : ""}
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
