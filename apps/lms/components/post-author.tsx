// Shared by the lesson Q&A and the course forum: who posted, and when.

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** "3 days ago", "just now". */
export function ago(iso: string) {
  const seconds = (new Date(iso).getTime() - Date.now()) / 1000;
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ["year", 31_536_000],
    ["month", 2_592_000],
    ["week", 604_800],
    ["day", 86_400],
    ["hour", 3_600],
    ["minute", 60],
  ];
  for (const [unit, size] of steps) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  }
  return "just now";
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";
}

export function PostAuthor({ name, staff, at }: { name: string; staff: boolean; at: string }) {
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <span
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
          staff ? "bg-primary text-primary-foreground" : "bg-foreground text-background"
        }`}
      >
        {initials(name)}
      </span>
      <span className="font-semibold text-foreground">{name}</span>
      {staff ? <span className="rounded bg-primary/10 px-1.5 py-0.5 font-semibold text-primary">Lecturer</span> : null}
      <span>· {ago(at)}</span>
    </div>
  );
}
