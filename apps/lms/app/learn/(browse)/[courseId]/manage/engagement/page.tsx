import { AlertTriangle, PlayCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { formatDuration, loadCourse } from "@/lib/courses";
import { loadVideoEngagement } from "@/lib/video-engagement";
import { percent, tenthRange, watchTime, type VideoStats } from "@/lib/video-engagement-calc";

export const metadata: Metadata = { title: "Video engagement" };

function Meter({ value, label }: { value: number; label: string }) {
  return (
    <span className="block space-y-1">
      <span className="block text-sm font-semibold tabular-nums">{label}</span>
      <span className="block h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.min(100, value)}%` }} />
      </span>
    </span>
  );
}

/** Ten small bars: where students who haven't finished stopped watching. */
function StopBars({ video }: { video: VideoStats }) {
  const max = Math.max(...video.stops);
  if (!max || !video.durationSeconds) return <span className="text-xs text-muted-foreground">No one stopped part-way</span>;
  const described = video.stops
    .map((n, i) => (n ? `${n} stopped at ${tenthRange(i, video.durationSeconds!)}` : null))
    .filter(Boolean)
    .join(", ");
  return (
    <span className="block space-y-1">
      <span className="flex h-8 items-end gap-0.5" role="img" aria-label={`Where unfinished viewers stopped: ${described}`}>
        {video.stops.map((n, i) => (
          <span
            key={i}
            title={`${tenthRange(i, video.durationSeconds!)}: ${n} student${n === 1 ? "" : "s"}`}
            className={`w-2.5 rounded-t-sm ${i === video.peakStop ? "bg-destructive" : "bg-muted-foreground/40"}`}
            style={{ height: `${n ? Math.max(12, (n / max) * 100) : 4}%` }}
          />
        ))}
      </span>
      {video.peakStop !== null ? (
        <span className="block text-xs text-muted-foreground">Most stop around {tenthRange(video.peakStop, video.durationSeconds)}</span>
      ) : null}
    </span>
  );
}

/** Per-video viewing for lecturers: who started, who finished, where students drop off. */
export default async function EngagementPage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const { course, canManage } = await loadCourse(courseId);
  if (!canManage) notFound();
  const { videos, enrolled } = await loadVideoEngagement(course.id);
  const totalWatch = videos.reduce((s, v) => s + v.watchSeconds, 0);
  const flagged = videos.filter((v) => v.dropOff);
  const unknownLength = videos.filter((v) => !v.durationSeconds).length;

  return (
    <main className="container max-w-5xl space-y-6 py-10">
      <div className="space-y-1">
        <Link href={`/learn/${course.id}/manage`} className="text-sm text-muted-foreground hover:underline">
          ← Back to manage {course.code}
        </Link>
        <h1 className="font-display text-3xl font-bold">Video engagement</h1>
        <p className="text-muted-foreground">How far your {enrolled} enrolled student{enrolled === 1 ? "" : "s"} get through each published video.</p>
      </div>

      {videos.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No published video lessons yet.</p>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border bg-card p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Total watching</p>
              <p className="mt-1 font-display text-2xl font-bold">{watchTime(totalWatch)}</p>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Videos finished</p>
              <p className="mt-1 font-display text-2xl font-bold">
                {percent(
                  videos.reduce((s, v) => s + v.finished, 0),
                  enrolled * videos.length
                )}
                %
              </p>
              <p className="text-xs text-muted-foreground">of all student-video pairs</p>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Worth a look</p>
              <p className="mt-1 font-display text-2xl font-bold">{flagged.length}</p>
              <p className="text-xs text-muted-foreground">video{flagged.length === 1 ? "" : "s"} most starters don&apos;t finish</p>
            </div>
          </section>

          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-muted/50 text-left text-xs font-semibold text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-2.5">Video</th>
                  <th scope="col" className="w-32 px-4 py-2.5">Started</th>
                  <th scope="col" className="w-32 px-4 py-2.5">Finished</th>
                  <th scope="col" className="w-32 px-4 py-2.5">Avg watched</th>
                  <th scope="col" className="w-44 px-4 py-2.5">Where they stop</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {videos.map((v) => (
                  <tr key={v.id} className={v.dropOff ? "bg-destructive/5" : ""}>
                    <td className="px-4 py-3 align-top">
                      <Link href={`/learn/${course.id}/lessons/${v.id}`} className="flex items-start gap-2 font-medium hover:underline">
                        <PlayCircle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden /> {v.title}
                      </Link>
                      <p className="pl-6 text-xs text-muted-foreground">
                        {v.section}
                        {formatDuration(v.durationSeconds) ? ` · ${formatDuration(v.durationSeconds)}` : ""}
                      </p>
                      {v.dropOff ? (
                        <p className="mt-1 flex items-center gap-1 pl-6 text-xs font-semibold text-destructive">
                          <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> Most students who start this don&apos;t finish it
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <Meter value={percent(v.started, enrolled)} label={`${v.started} of ${enrolled}`} />
                    </td>
                    <td className="px-4 py-3 align-top">
                      <Meter value={percent(v.finished, enrolled)} label={`${v.finished} (${percent(v.finished, enrolled)}%)`} />
                    </td>
                    <td className="px-4 py-3 align-top">
                      {v.averageWatched === null ? (
                        <span className="text-xs text-muted-foreground">{v.started ? "Length not known yet" : "Not watched yet"}</span>
                      ) : (
                        <Meter value={Math.round(v.averageWatched * 100)} label={`${Math.round(v.averageWatched * 100)}%`} />
                      )}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <StopBars video={v} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="text-xs text-muted-foreground">
            A video counts as finished once most of it has been watched. &ldquo;Avg watched&rdquo; is over students who started it.
            {unknownLength
              ? ` ${unknownLength} video${unknownLength === 1 ? "'s" : "s'"} length isn't known yet; it's learned the first time you play it, so open those lessons once.`
              : ""}
          </p>
        </>
      )}
    </main>
  );
}
