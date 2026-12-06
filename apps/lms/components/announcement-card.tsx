import { Megaphone, Pin } from "lucide-react";

import { sanitizeLessonHtml } from "@/lib/rich-text";

export type Announcement = {
  id: string;
  title: string;
  body: string;
  author_name: string;
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
};

export const ANNOUNCEMENT_COLUMNS = "id, title, body, author_name, is_pinned, created_at, updated_at";

const when = new Intl.DateTimeFormat("en-NG", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Africa/Lagos",
});

const WEEK = 7 * 24 * 60 * 60 * 1000;

/** One announcement as students see it. `children` holds staff controls. */
export function AnnouncementCard({
  announcement: a,
  now,
  children,
}: {
  announcement: Announcement;
  now: number;
  children?: React.ReactNode;
}) {
  const isNew = now - Date.parse(a.created_at) < WEEK;
  const edited = Date.parse(a.updated_at) - Date.parse(a.created_at) > 60_000;
  return (
    <article className={`space-y-2 rounded-lg border p-4 ${a.is_pinned ? "border-primary/40 bg-primary/5" : "bg-card"}`}>
      <header className="flex flex-wrap items-start gap-x-3 gap-y-1">
        {a.is_pinned ? (
          <Pin className="mt-1 h-4 w-4 shrink-0 text-primary" aria-label="Pinned" />
        ) : (
          <Megaphone className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        )}
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold leading-snug">
            {a.title}
            {isNew ? <span className="ml-2 rounded bg-success/15 px-1.5 py-0.5 align-middle text-[11px] font-bold uppercase text-success">New</span> : null}
          </h3>
          <p className="text-xs text-muted-foreground">
            {a.author_name || "Course staff"} · {when.format(new Date(a.created_at))}
            {edited ? " · edited" : ""}
          </p>
        </div>
        {children}
      </header>
      {a.body ? <div className="lesson-content text-sm" dangerouslySetInnerHTML={{ __html: sanitizeLessonHtml(a.body) }} /> : null}
    </article>
  );
}
