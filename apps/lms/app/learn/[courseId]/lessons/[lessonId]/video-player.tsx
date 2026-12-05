"use client";

import { useEffect, useRef, useState } from "react";

import { saveProgress } from "./actions";

// Minimal typings for the parts of the YouTube IFrame Player API we use.
type YTPlayer = {
  getCurrentTime(): number;
  getDuration(): number;
  destroy(): void;
};
type YTNamespace = {
  Player: new (
    element: HTMLElement,
    options: {
      host?: string;
      videoId: string;
      playerVars?: Record<string, number | string>;
      events?: {
        onReady?: () => void;
        onStateChange?: (event: { data: number }) => void;
      };
    }
  ) => YTPlayer;
  PlayerState: { ENDED: 0; PLAYING: 1; PAUSED: 2 };
};
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<YTNamespace> | null = null;
function loadYouTubeApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!apiPromise) {
    apiPromise = new Promise((resolve) => {
      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        previous?.();
        resolve(window.YT!);
      };
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      document.head.appendChild(script);
    });
  }
  return apiPromise;
}

const SAVE_EVERY_MS = 15_000;

export function VideoPlayer({
  lessonId,
  videoId,
  startAt,
  initialWatched,
  initiallyCompleted,
}: {
  lessonId: string;
  videoId: string;
  startAt: number;
  initialWatched: number;
  initiallyCompleted: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [completed, setCompleted] = useState(initiallyCompleted);
  const [watched, setWatched] = useState(initialWatched);
  const [duration, setDuration] = useState<number | null>(null);

  useEffect(() => {
    let player: YTPlayer | null = null;
    let tick: ReturnType<typeof setInterval> | null = null;
    let lastSave = Date.now();
    let lastTime = startAt;
    let watchedSoFar = initialWatched;
    let disposed = false;

    const save = (ended = false) => {
      if (!player) return;
      lastSave = Date.now();
      const total = player.getDuration() || null;
      void saveProgress({
        lessonId,
        positionSeconds: ended ? 0 : player.getCurrentTime(),
        watchedSeconds: watchedSoFar,
        durationSeconds: total,
        ended,
      }).then((result) => {
        if (result.ok && result.completed) setCompleted(true);
      });
    };

    const stopTicking = () => {
      if (tick) clearInterval(tick);
      tick = null;
    };

    // Count only time that was actually played: a jump of more than two
    // seconds between one-second ticks is a seek, not watching.
    const startTicking = () => {
      stopTicking();
      lastTime = player?.getCurrentTime() ?? lastTime;
      tick = setInterval(() => {
        if (!player) return;
        const now = player.getCurrentTime();
        const delta = now - lastTime;
        if (delta > 0 && delta <= 2) {
          watchedSoFar += delta;
          setWatched(Math.round(watchedSoFar));
        }
        lastTime = now;
        if (Date.now() - lastSave >= SAVE_EVERY_MS) save();
      }, 1000);
    };

    void loadYouTubeApi().then((YT) => {
      if (disposed || !container.current) return;
      player = new YT.Player(container.current, {
        host: "https://www.youtube-nocookie.com",
        videoId,
        playerVars: { start: Math.floor(startAt), rel: 0, playsinline: 1, modestbranding: 1 },
        events: {
          onReady: () => setDuration(player?.getDuration() || null),
          onStateChange: ({ data }) => {
            if (data === YT.PlayerState.PLAYING) startTicking();
            if (data === YT.PlayerState.PAUSED) {
              stopTicking();
              save();
            }
            if (data === YT.PlayerState.ENDED) {
              stopTicking();
              save(true);
            }
          },
        },
      });
    });

    const onHide = () => {
      if (document.visibilityState === "hidden") save();
    };
    document.addEventListener("visibilitychange", onHide);

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onHide);
      stopTicking();
      save();
      player?.destroy();
    };
  }, [lessonId, videoId, startAt, initialWatched]);

  const percent = duration ? Math.min(100, Math.round((watched / duration) * 100)) : null;

  return (
    <div className="space-y-2">
      <div className="aspect-video w-full overflow-hidden rounded-xl bg-black">
        <div ref={container} className="h-full w-full [&>iframe]:h-full [&>iframe]:w-full" />
      </div>
      <p className="text-xs text-muted-foreground">
        {completed
          ? "✓ Lesson complete"
          : percent !== null
            ? `Watched ${percent}% · the lesson completes at 90%`
            : "Your progress is saved as you watch."}
      </p>
    </div>
  );
}
