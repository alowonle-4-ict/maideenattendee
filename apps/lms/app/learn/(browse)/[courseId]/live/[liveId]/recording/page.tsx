import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { InAppVideo } from "@/components/in-app-video";
import { loadCourse } from "@/lib/courses";

export const metadata: Metadata = { title: "Class recording" };

type Params = { params: Promise<{ courseId: string; liveId: string }> };

const when = new Intl.DateTimeFormat("en-NG", {
  weekday: "long",
  day: "numeric",
  month: "long",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Africa/Lagos",
});

/** A live class's recording, played in the app. Only people who can view the course get here (loadCourse + RLS). */
export default async function RecordingPage({ params }: Params) {
  const { courseId, liveId } = await params;
  const { supabase, course } = await loadCourse(courseId);
  const { data: live } = await supabase
    .schema("lms")
    .from("live_sessions")
    .select("id, title, starts_at, recording_youtube_id")
    .eq("id", liveId)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!live?.recording_youtube_id) notFound();

  return (
    <main className="container max-w-4xl space-y-4 py-8">
      <Link href={`/learn/${course.id}`} className="text-sm text-muted-foreground hover:underline">
        ← Back to {course.code}
      </Link>
      <div className="overflow-hidden rounded-lg border">
        <InAppVideo videoId={live.recording_youtube_id as string} title={live.title as string} />
      </div>
      <div>
        <h1 className="font-display text-2xl font-bold">{live.title as string}</h1>
        <p className="text-sm text-muted-foreground">Recorded {when.format(new Date(live.starts_at as string))}</p>
      </div>
    </main>
  );
}
