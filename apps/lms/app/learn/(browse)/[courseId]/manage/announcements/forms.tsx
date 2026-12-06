"use client";

import { useActionState } from "react";

import { RichTextEditor } from "@/components/rich-text-editor";

import { postAnnouncement, updateAnnouncement, type FormState } from "./actions";

const initial: FormState = { ok: false, message: null };
const input = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm";
const button = "rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60";

/** Posts a new announcement, or edits one when `announcement` is given. */
export function AnnouncementForm({
  courseId,
  announcement,
  canEmail = false,
}: {
  courseId: string;
  canEmail?: boolean;
  announcement?: { id: string; title: string; body: string; isPinned: boolean };
}) {
  const [state, action, pending] = useActionState(announcement ? updateAnnouncement : postAnnouncement, initial);
  // A new key after each post clears the form for the next announcement.
  const key = state.saved ?? 0;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="courseId" value={courseId} />
      {announcement ? <input type="hidden" name="announcementId" value={announcement.id} /> : null}
      <div key={key} className="space-y-4">
        <label className="block space-y-1.5 text-sm font-medium">
          <span>Title</span>
          <input
            name="title"
            required
            maxLength={200}
            defaultValue={announcement?.title ?? ""}
            placeholder="e.g. Test 1 moved to Friday"
            className={input}
          />
        </label>
        <div className="space-y-1.5 text-sm font-medium">
          <span>Message</span>
          <RichTextEditor name="body" courseId={courseId} initialValue={announcement?.body ?? ""} height={300} />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="isPinned" defaultChecked={announcement?.isPinned ?? false} className="h-4 w-4" />
          <span>Pin to the top of the course page</span>
        </label>
        {canEmail && !announcement ? (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="emailStudents" defaultChecked className="h-4 w-4" />
            <span>Also email it to registered students</span>
          </label>
        ) : null}
      </div>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={button}>
          {pending ? (announcement ? "Saving…" : "Posting…") : announcement ? "Save changes" : "Post announcement"}
        </button>
        {state.message ? (
          <p role="status" className={`text-sm ${state.ok ? "text-success" : "text-destructive"}`}>
            {state.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
