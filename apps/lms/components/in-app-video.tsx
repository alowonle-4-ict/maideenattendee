"use client";

import { Maximize, Minimize, Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

// YouTube videos played inside the LMS with our own controls, so students
// stay in the app: YouTube's control bar, title link, logo link and "more
// videos" end screen are hidden behind our own layer, which takes all clicks.
// The video still streams from YouTube (youtube-nocookie.com).

type YTPlayer = {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  mute(): void;
  unMute(): void;
  isMuted(): boolean;
  setPlaybackRate(rate: number): void;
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

// YT.PlayerState values.
const ENDED = 0;
const PLAYING = 1;
const PAUSED = 2;
const BUFFERING = 3;

export type VideoState = "playing" | "paused" | "ended";
export type VideoApi = { getCurrentTime(): number; getDuration(): number; seekTo(seconds: number): void };

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export function InAppVideo({
  videoId,
  startAt = 0,
  title,
  onReady,
  onStateChange,
}: {
  videoId: string;
  startAt?: number;
  title?: string;
  onReady?: (api: VideoApi) => void;
  onStateChange?: (state: VideoState) => void;
}) {
  const wrapper = useRef<HTMLDivElement>(null);
  const mount = useRef<HTMLDivElement>(null);
  const player = useRef<YTPlayer | null>(null);
  const callbacks = useRef({ onReady, onStateChange });
  callbacks.current = { onReady, onStateChange };

  const [ready, setReady] = useState(false);
  const [started, setStarted] = useState(false);
  const [state, setState] = useState<"idle" | "playing" | "paused" | "buffering" | "ended">("idle");
  const [time, setTime] = useState(startAt);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let disposed = false;
    let ticker: ReturnType<typeof setInterval> | null = null;
    void loadYouTubeApi().then((YT) => {
      if (disposed || !mount.current) return;
      const target = document.createElement("div");
      mount.current.appendChild(target);
      const p = new YT.Player(target, {
        host: "https://www.youtube-nocookie.com",
        videoId,
        playerVars: {
          start: Math.floor(startAt),
          controls: 0, // our own control bar instead of YouTube's
          disablekb: 1,
          fs: 0, // our own fullscreen keeps the controls
          rel: 0,
          iv_load_policy: 3,
          playsinline: 1,
          modestbranding: 1,
        },
        events: {
          onReady: () => {
            if (disposed) return;
            player.current = p;
            setReady(true);
            setDuration(p.getDuration() || 0);
            callbacks.current.onReady?.({
              getCurrentTime: () => p.getCurrentTime(),
              getDuration: () => p.getDuration(),
              seekTo: (seconds: number) => {
                p.seekTo(seconds, true);
                setTime(seconds);
              },
            });
            ticker = setInterval(() => {
              setTime(p.getCurrentTime());
              setDuration((d) => d || p.getDuration() || 0);
            }, 250);
          },
          onStateChange: ({ data }) => {
            if (data === PLAYING) {
              setStarted(true);
              setState("playing");
              setDuration(p.getDuration() || 0);
              callbacks.current.onStateChange?.("playing");
            } else if (data === PAUSED) {
              setState("paused");
              callbacks.current.onStateChange?.("paused");
            } else if (data === BUFFERING) {
              setState("buffering");
            } else if (data === ENDED) {
              setState("ended");
              callbacks.current.onStateChange?.("ended");
            }
          },
        },
      });
    });
    return () => {
      disposed = true;
      if (ticker) clearInterval(ticker);
      player.current?.destroy();
      player.current = null;
      if (mount.current) mount.current.innerHTML = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId, startAt]);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === wrapper.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const playing = state === "playing" || state === "buffering";

  const toggle = useCallback(() => {
    const p = player.current;
    if (!p) return;
    if (state === "ended") {
      p.seekTo(0, true);
      p.playVideo();
    } else if (playing) p.pauseVideo();
    else p.playVideo();
  }, [playing, state]);

  const seek = (seconds: number) => {
    const p = player.current;
    if (!p) return;
    const to = Math.min(Math.max(0, seconds), duration || seconds);
    p.seekTo(to, true);
    setTime(to);
  };

  const toggleMute = () => {
    const p = player.current;
    if (!p) return;
    if (p.isMuted()) p.unMute();
    else p.mute();
    setMuted(!muted);
  };

  const changeSpeed = (rate: number) => {
    player.current?.setPlaybackRate(rate);
    setSpeed(rate);
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void wrapper.current?.requestFullscreen?.();
  };

  // Show the controls while the pointer moves; hide them during playback.
  const nudge = () => {
    setShowControls(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setShowControls(false), 2500);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === " " || e.key === "k") {
      e.preventDefault();
      toggle();
    } else if (e.key === "ArrowRight") seek(time + 5);
    else if (e.key === "ArrowLeft") seek(time - 5);
    else if (e.key === "m") toggleMute();
    else if (e.key === "f") toggleFullscreen();
    nudge();
  };

  const controlsVisible = !playing || showControls;

  return (
    <div
      ref={wrapper}
      tabIndex={0}
      role="region"
      aria-label={title ? `Video: ${title}` : "Video player"}
      onKeyDown={onKey}
      onPointerMove={nudge}
      className="group relative aspect-video w-full select-none overflow-hidden bg-black outline-none"
    >
      {/* The YouTube player itself. It never receives clicks. */}
      <div ref={mount} className="pointer-events-none absolute inset-0 [&_iframe]:h-full [&_iframe]:w-full" />

      {/* Our click layer: covers YouTube's title, logo and suggestions. */}
      <button
        type="button"
        aria-label={playing ? "Pause" : "Play"}
        onClick={() => {
          toggle();
          nudge();
        }}
        onDoubleClick={toggleFullscreen}
        className="absolute inset-0 z-10 cursor-pointer"
      />

      {/* Before the first play: our own poster, so no YouTube title bar or logo shows. */}
      {!started || state === "ended" ? (
        <div className="pointer-events-none absolute inset-0 z-20 bg-black">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`}
            alt=""
            className="h-full w-full object-cover opacity-80"
          />
        </div>
      ) : null}

      {/* Paused or finished: dim the frame (hides YouTube's pause/end overlays) and show our button. */}
      {!started || state === "paused" || state === "ended" ? (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/60">
          {/* Solid band over the top edge, where YouTube shows its title and channel when paused. */}
          <div
            className="absolute inset-x-0 top-0 h-[30%]"
            style={{ background: "linear-gradient(to bottom, #000 0%, #000 72%, transparent 100%)" }}
          />
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/95 text-slate-900 shadow-lg sm:h-20 sm:w-20">
            {state === "ended" ? (
              <RotateCcw className="h-7 w-7 sm:h-8 sm:w-8" aria-hidden />
            ) : (
              <Play className="ml-1 h-7 w-7 fill-current sm:h-8 sm:w-8" aria-hidden />
            )}
          </span>
          {!ready ? <span className="sr-only">Loading video</span> : null}
        </div>
      ) : null}

      {state === "buffering" ? (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <span className="h-10 w-10 animate-spin rounded-full border-4 border-white/30 border-t-white" />
        </div>
      ) : null}

      {/* Control bar */}
      <div
        className={`absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black via-black/80 to-transparent px-3 pb-2 pt-10 text-white transition-opacity ${
          controlsVisible ? "opacity-100" : "opacity-0"
        }`}
      >
        <input
          type="range"
          min={0}
          max={Math.max(1, Math.floor(duration))}
          step={1}
          value={Math.min(Math.floor(time), Math.floor(duration) || 0)}
          onChange={(e) => seek(Number(e.target.value))}
          aria-label="Seek"
          disabled={!ready}
          className="h-3 w-full cursor-pointer accent-primary"
        />
        <div className="mt-1.5 flex items-center gap-3 text-sm">
          <button type="button" onClick={toggle} disabled={!ready} aria-label={playing ? "Pause" : "Play"} className="p-1">
            {playing ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 fill-current" />}
          </button>
          <button type="button" onClick={toggleMute} disabled={!ready} aria-label={muted ? "Unmute" : "Mute"} className="p-1">
            {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
          </button>
          <span className="tabular-nums text-xs sm:text-sm">
            {clock(time)} / {clock(duration)}
          </span>
          <label className="ml-auto flex items-center gap-1 text-xs">
            <span className="sr-only">Playback speed</span>
            <select
              value={speed}
              onChange={(e) => changeSpeed(Number(e.target.value))}
              disabled={!ready}
              className="rounded bg-white/15 px-1.5 py-0.5 text-white [&>option]:text-slate-900"
            >
              {SPEEDS.map((s) => (
                <option key={s} value={s}>
                  {s}×
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={toggleFullscreen} aria-label={fullscreen ? "Exit full screen" : "Full screen"} className="p-1">
            {fullscreen ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
          </button>
        </div>
      </div>
    </div>
  );
}
