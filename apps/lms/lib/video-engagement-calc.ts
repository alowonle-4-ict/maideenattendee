// Video engagement for lecturers (tested in video-engagement-calc.test.ts).
//
// For each video lesson, among students registered for the course:
//   started:  has any watch progress on it
//   finished: the video counted as complete (most of it watched)
//   averageWatched: average share of the video watched, over starters
//   stops: where starters who haven't finished last left off, in tenths of
//          the video, to show where students drop off
// Progress from people who aren't registered students (lecturers previewing)
// is ignored.

export type VideoLesson = { id: string; title: string; section: string; durationSeconds: number | null };
export type WatchRow = {
  student_id: string;
  lesson_id: string;
  watched_seconds: number;
  last_position_seconds: number;
  completed_at: string | null;
};

export type VideoStats = VideoLesson & {
  enrolled: number;
  started: number;
  finished: number;
  /** 0-1, or null when the video length isn't known yet or nobody started. */
  averageWatched: number | null;
  /** Ten counts: students who stopped in each tenth of the video without finishing. */
  stops: number[];
  /** The tenth (0-9) where most unfinished viewers stopped, or null. */
  peakStop: number | null;
  /** Many starters don't finish: worth a look. */
  dropOff: boolean;
  watchSeconds: number;
};

export const DROP_OFF_MIN_STARTERS = 3;
export const DROP_OFF_FINISH_RATE = 0.5;

export function videoStats(videos: VideoLesson[], rows: WatchRow[], enrolledIds: string[]): VideoStats[] {
  const enrolled = new Set(enrolledIds);
  const byLesson = new Map<string, WatchRow[]>();
  for (const r of rows) {
    if (!enrolled.has(r.student_id)) continue;
    byLesson.set(r.lesson_id, [...(byLesson.get(r.lesson_id) ?? []), r]);
  }

  return videos.map((v) => {
    const list = byLesson.get(v.id) ?? [];
    const starters = list.filter((r) => r.watched_seconds > 0 || r.completed_at);
    const finished = starters.filter((r) => r.completed_at).length;
    const stops = Array<number>(10).fill(0);
    let shareSum = 0;
    for (const r of starters) {
      if (v.durationSeconds) shareSum += r.completed_at ? Math.max(Math.min(1, r.watched_seconds / v.durationSeconds), 0.9) : Math.min(1, r.watched_seconds / v.durationSeconds);
      if (!r.completed_at && v.durationSeconds) {
        const tenth = Math.min(9, Math.max(0, Math.floor((r.last_position_seconds / v.durationSeconds) * 10)));
        stops[tenth] += 1;
      }
    }
    const unfinished = stops.reduce((a, b) => a + b, 0);
    const peak = unfinished ? stops.indexOf(Math.max(...stops)) : null;
    return {
      ...v,
      enrolled: enrolled.size,
      started: starters.length,
      finished,
      averageWatched: v.durationSeconds && starters.length ? shareSum / starters.length : null,
      stops,
      peakStop: peak,
      dropOff: starters.length >= DROP_OFF_MIN_STARTERS && finished / starters.length < DROP_OFF_FINISH_RATE,
      watchSeconds: starters.reduce((sum, r) => sum + r.watched_seconds, 0),
    };
  });
}

/** Whole percent of `part` in `whole`, 0 when whole is 0. */
export function percent(part: number, whole: number): number {
  return whole ? Math.round((part / whole) * 100) : 0;
}

/** The time range a tenth of the video covers, e.g. "1:30–2:00". */
export function tenthRange(tenth: number, durationSeconds: number): string {
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  return `${fmt((tenth / 10) * durationSeconds)}–${fmt(((tenth + 1) / 10) * durationSeconds)}`;
}

/** "3h 20m" / "45m" / "under a minute" of total watching. */
export function watchTime(seconds: number): string {
  if (seconds < 60) return "under a minute";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}
