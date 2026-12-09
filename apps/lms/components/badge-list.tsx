import { Clock, Footprints, Layers, Lock, Target, Trophy, type LucideIcon } from "lucide-react";
import Link from "next/link";

import { iconFor, type BadgeIcon, type BadgeStatus } from "@/lib/badges";

const ICONS: Record<BadgeIcon, LucideIcon> = { footprints: Footprints, layers: Layers, trophy: Trophy, target: Target, clock: Clock };

const earnedFormat = new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" });

export function BadgeMedal({ icon, earned, size = "md" }: { icon: BadgeIcon; earned: boolean; size?: "sm" | "md" }) {
  const Icon = ICONS[icon];
  const box = size === "sm" ? "h-8 w-8" : "h-10 w-10";
  return (
    <span
      className={`relative inline-flex ${box} shrink-0 items-center justify-center rounded-full ${earned ? "bg-warning/15 text-warning ring-2 ring-warning/40" : "bg-muted text-muted-foreground"}`}
      aria-hidden
    >
      <Icon className={size === "sm" ? "h-4 w-4" : "h-5 w-5"} />
      {!earned ? <Lock className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full bg-card p-0.5" /> : null}
    </span>
  );
}

/** A student's badges for a course: earned ones first, then what's left with progress. */
export function BadgeList({ badges }: { badges: BadgeStatus[] }) {
  const earned = badges.filter((b) => b.earned).length;
  return (
    <div className="space-y-2">
      <p className="text-sm font-bold">
        Badges <span className="font-normal text-muted-foreground">· {earned} of {badges.length}</span>
      </p>
      <ul className="space-y-2">
        {badges.map((b) => (
          <li key={b.key} className="flex items-center gap-3">
            <BadgeMedal icon={b.icon} earned={b.earned} />
            <span className="min-w-0 flex-1">
              <span className={`block truncate text-sm font-medium ${b.earned ? "" : "text-muted-foreground"}`} title={b.title}>
                {b.title}
              </span>
              <span className="block text-xs text-muted-foreground">
                {b.earned
                  ? `Earned ${b.earnedAt ? earnedFormat.format(new Date(b.earnedAt)) : ""}`
                  : `${b.description}${b.total > 1 ? ` ${b.done} of ${b.total}.` : ""}`}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The student's most recently earned badges across their courses, for the My learning page. */
export function RecentBadges({ badges }: { badges: { key: string; title: string; earnedAt: string; courseId: string; courseCode: string }[] }) {
  if (!badges.length) return null;
  return (
    <section className="space-y-3">
      <h2 className="font-display text-2xl font-bold">Recent badges</h2>
      <ul className="flex gap-3 overflow-x-auto pb-1">
        {badges.map((b) => (
          <li key={`${b.courseId}:${b.key}`} className="shrink-0">
            <Link
              href={`/learn/${b.courseId}`}
              className="flex w-56 items-center gap-3 rounded-lg border bg-card px-3 py-2.5 hover:bg-muted/60"
            >
              <BadgeMedal icon={iconFor(b.key)} earned size="sm" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium" title={b.title}>
                  {b.title}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {b.courseCode} · {earnedFormat.format(new Date(b.earnedAt))}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
