// YouTube helpers. Lessons store only the 11-character video id; the
// database enforces the same format (lms.lessons.youtube_video_id).

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

/**
 * Extracts a video id from the URL forms people paste: watch?v=, youtu.be/,
 * /embed/, /shorts/, /live/, or a bare id. Returns null for anything else,
 * including playlist-only links.
 */
export function parseYouTubeId(input: string): string | null {
  const value = input.trim();
  if (VIDEO_ID.test(value)) return value;

  let url: URL;
  try {
    url = new URL(value.startsWith("http") ? value : `https://${value}`);
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^(www\.|m\.|music\.)/, "");
  let candidate: string | null = null;

  if (host === "youtu.be") {
    candidate = url.pathname.split("/")[1] ?? null;
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (url.pathname === "/watch") {
      candidate = url.searchParams.get("v");
    } else {
      const [, kind, id] = url.pathname.split("/");
      if (kind && ["embed", "shorts", "live", "v"].includes(kind)) candidate = id ?? null;
    }
  }

  return candidate && VIDEO_ID.test(candidate) ? candidate : null;
}

export function youtubeThumbnail(videoId: string) {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

/** Title lookup through YouTube's public oEmbed endpoint (no API key needed). */
export async function fetchYouTubeTitle(videoId: string): Promise<string | null> {
  try {
    const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const response = await fetch(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watchUrl)}`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (!response.ok) return null;
    const data = (await response.json()) as { title?: unknown };
    return typeof data.title === "string" ? data.title.slice(0, 200) : null;
  } catch {
    return null;
  }
}

/** A lesson counts as complete once this share of the video has been watched. */
export const COMPLETION_RATIO = 0.9;
