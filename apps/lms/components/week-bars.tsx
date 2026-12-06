import { weekLabel, type WeekCount } from "@/lib/course-analytics-calc";

/** A single-series weekly bar chart with hover values and a table view. */
export function WeekBars({ data, noun }: { data: WeekCount[]; noun: [string, string] }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  const total = data.reduce((t, d) => t + d.count, 0);
  const label = (n: number) => `${n} ${n === 1 ? noun[0] : noun[1]}`;
  return (
    <figure className="space-y-2">
      <div className="flex items-stretch gap-2">
        <div className="flex w-6 flex-col justify-between text-right text-[11px] tabular-nums text-muted-foreground" aria-hidden>
          <span>{max}</span>
          <span>0</span>
        </div>
        <div
          className="flex h-36 flex-1 items-end gap-[2px] border-b border-l border-border/70 pl-[2px]"
          role="img"
          aria-label={`${label(total)} over the last ${data.length} weeks; most in one week: ${max}`}
        >
          {data.map((d) => (
            <div key={d.week} className="group relative flex h-full flex-1 items-end" title={`Week of ${weekLabel(d.week)}: ${label(d.count)}`}>
              <div
                className={`w-full rounded-t ${d.count ? "bg-primary group-hover:bg-primary/80" : "bg-muted"}`}
                style={{ height: d.count ? `${Math.max(4, (d.count / max) * 100)}%` : "2px" }}
              />
              <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded bg-foreground px-2 py-1 text-xs text-background group-hover:block">
                {weekLabel(d.week)}: {d.count}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="ml-8 flex justify-between text-[11px] text-muted-foreground" aria-hidden>
        <span>{weekLabel(data[0]?.week ?? "")}</span>
        <span>{weekLabel(data[Math.floor(data.length / 2)]?.week ?? "")}</span>
        <span>{weekLabel(data.at(-1)?.week ?? "")}</span>
      </div>
      <details className="text-xs">
        <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Show as a table</summary>
        <table className="mt-2 w-full max-w-xs">
          <thead className="text-left text-muted-foreground">
            <tr>
              <th scope="col" className="py-1">Week of</th>
              <th scope="col" className="py-1 text-right">{noun[1]}</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.week}>
                <td className="py-0.5">{weekLabel(d.week)}</td>
                <td className="py-0.5 text-right tabular-nums">{d.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
