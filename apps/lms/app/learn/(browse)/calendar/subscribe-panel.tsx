"use client";

import { CalendarPlus, Check, Copy, RefreshCw } from "lucide-react";
import { useState } from "react";

import { getFeedToken, resetFeedToken, type FeedResult } from "./actions";

/** Lets the user add their LMS calendar to Google Calendar or their phone. */
export function SubscribePanel() {
  const [token, setToken] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const run = async (action: () => Promise<FeedResult>) => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await action();
      if (result.ok) setToken(result.token);
      else setMessage(result.message);
    } catch {
      setMessage("Something went wrong. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const httpsUrl = token ? `${window.location.origin}/api/calendar/${token}.ics` : "";
  const webcalUrl = httpsUrl.replace(/^https?:/, "webcal:");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(httpsUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setMessage("Couldn't copy. Select the link and copy it yourself.");
    }
  };

  return (
    <section className="space-y-3 rounded-xl border bg-card p-5">
      <div className="flex items-start gap-3">
        <CalendarPlus className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
        <div className="space-y-1">
          <h2 className="font-bold">Add to your calendar</h2>
          <p className="text-sm text-muted-foreground">
            See due dates, quizzes and live classes in Google Calendar or on your phone. They update by themselves when lecturers make changes.
          </p>
        </div>
      </div>

      {!token ? (
        <button
          type="button"
          onClick={() => run(getFeedToken)}
          disabled={busy}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60"
        >
          {busy ? "Getting your link…" : "Get my calendar link"}
        </button>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <a
              href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcalUrl)}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
            >
              Add to Google Calendar
            </a>
            <a href={webcalUrl} className="rounded-lg border px-4 py-2 text-sm font-semibold hover:bg-muted">
              iPhone, Mac or Outlook
            </a>
          </div>
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={httpsUrl}
              onFocus={(e) => e.currentTarget.select()}
              aria-label="Your private calendar link"
              className="min-w-0 flex-1 rounded-lg border border-input bg-background px-3 py-2 font-mono text-xs"
            />
            <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-muted">
              {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />} {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            Keep this link private: anyone who has it can see your course dates.{" "}
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (window.confirm("Make a new link? The old one stops working, so you'll need to add your calendar again.")) run(resetFeedToken);
              }}
              className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-2 hover:underline"
            >
              <RefreshCw className="h-3 w-3" aria-hidden /> Make a new link
            </button>
          </p>
        </div>
      )}

      {message ? (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      ) : null}
    </section>
  );
}
