"use client";

import { useEffect, useRef, useState } from "react";

import { InAppVideo, type VideoApi, type VideoState } from "@/components/in-app-video";
import { videoClock } from "@/lib/video-clock";

import { saveProgress } from "./actions";

const SAVE_EVERY_MS = 15_000;

/** Lesson video, played in the app, with watch-time tracking for completion. */
export function VideoPlayer({
  lessonId,
  videoId,
  title,
  startAt,
  initialWatched,
  initiallyCompleted,
}: {
  lessonId: string;
  videoId: string;
  title?: string;
  startAt: number;
  initialWatched: number;
  initiallyCompleted: boolean;
}) {
  const [completed, setCompleted] = useState(initiallyCompleted);
  const [watched, setWatched] = useState(initialWatched);
  const [duration, setDuration] = useState<number | null>(null);

  const api = useRef<VideoApi | null>(null);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastSave = useRef(Date.now());
  const lastTime = useRef(startAt);
  const watchedSoFar = useRef(initialWatched);

  const save = (ended = false) => {
    const player = api.current;
    if (!player) return;
    lastSave.current = Date.now();
    void saveProgress({
      lessonId,
      positionSeconds: ended ? 0 : player.getCurrentTime(),
      watchedSeconds: watchedSoFar.current,
      durationSeconds: player.getDuration() || null,
      ended,
    }).then((result) => {
      if (result.ok && result.completed) setCompleted(true);
    });
  };
  const saveRef = useRef(save);
  saveRef.current = save;

  const stopTicking = () => {
    if (tick.current) clearInterval(tick.current);
    tick.current = null;
  };

  // Count only time that was actually played: a jump of more than two
  // seconds between one-second ticks is a seek, not watching.
  const startTicking = () => {
    stopTicking();
    lastTime.current = api.current?.getCurrentTime() ?? lastTime.current;
    tick.current = setInterval(() => {
      const player = api.current;
      if (!player) return;
      const now = player.getCurrentTime();
      const delta = now - lastTime.current;
      if (delta > 0 && delta <= 2) {
        watchedSoFar.current += delta;
        setWatched(Math.round(watchedSoFar.current));
      }
      lastTime.current = now;
      if (Date.now() - lastSave.current >= SAVE_EVERY_MS) saveRef.current();
    }, 1000);
  };

  const onStateChange = (state: VideoState) => {
    if (state === "playing") startTicking();
    else {
      stopTicking();
      save(state === "ended");
    }
  };

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") saveRef.current();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      stopTicking();
      saveRef.current();
      if (api.current) videoClock.clear(api.current);
    };
  }, [lessonId]);

  const percent = duration ? Math.min(100, Math.round((watched / duration) * 100)) : null;

  return (
    <div>
      <InAppVideo
        videoId={videoId}
        startAt={startAt}
        title={title}
        onReady={(player) => {
          api.current = player;
          videoClock.set(player);
          setDuration(player.getDuration() || null);
        }}
        onStateChange={onStateChange}
      />
      <p className="border-b px-4 py-2 text-xs text-muted-foreground sm:px-6">
        {completed
          ? "✓ Lesson complete"
          : percent !== null
            ? `Watched ${percent}% · the lesson completes at 90%`
            : "Your progress is saved as you watch."}
      </p>
    </div>
  );
}
