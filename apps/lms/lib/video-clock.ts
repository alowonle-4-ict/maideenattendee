// Lets other parts of a lesson page (the Notes tab) read the video's current
// time and jump to a point in it. The lesson's video player registers
// itself here when it's ready; there's at most one video per page.

import type { VideoApi } from "@/components/in-app-video";

let current: VideoApi | null = null;

export const videoClock = {
  set(api: VideoApi) {
    current = api;
  },
  clear(api: VideoApi) {
    if (current === api) current = null;
  },
  /** Whole seconds into the video, or null when no video is ready. */
  now(): number | null {
    return current ? Math.max(0, Math.floor(current.getCurrentTime())) : null;
  },
  /** Jumps the video to `seconds`; false when no video is ready. */
  seek(seconds: number): boolean {
    if (!current) return false;
    current.seekTo(seconds);
    return true;
  },
};

/** A "?t=75" link's start time in whole seconds, or null when missing or invalid. */
export function parseStartTime(value: string | undefined): number | null {
  if (!value || !/^\d{1,5}$/.test(value)) return null;
  const seconds = Number(value);
  return seconds <= 86_400 ? seconds : null;
}

/** 75 → "1:15", 3723 → "1:02:03". */
export function formatVideoTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}
