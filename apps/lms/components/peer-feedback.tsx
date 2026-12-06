import { scoreLabel, summarize } from "@/lib/peer-review";

export type PeerFeedbackReview = { key: string; reviewer?: string; scores: number[]; comment: string };

/** Average scores per criterion and each review's comment. Reviewer names only for staff. */
export function PeerFeedback({ criteria, reviews }: { criteria: string[]; reviews: PeerFeedbackReview[] }) {
  const s = summarize(
    reviews.map((r) => r.scores),
    criteria.length,
  );
  return (
    <div className="space-y-4">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
          <tr>
            <th scope="col" className="py-1.5 pr-3">Criterion</th>
            <th scope="col" className="py-1.5 text-right">Average</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {criteria.map((c, i) => (
            <tr key={i}>
              <td className="py-2 pr-3">{c}</td>
              <td className="py-2 text-right tabular-nums">{scoreLabel(s.perCriterion[i] ?? null)}</td>
            </tr>
          ))}
          <tr className="font-semibold">
            <td className="py-2 pr-3">Overall</td>
            <td className="py-2 text-right tabular-nums">{scoreLabel(s.overall)}</td>
          </tr>
        </tbody>
      </table>
      <ol className="space-y-3">
        {reviews.map((r, n) => (
          <li key={r.key} className="space-y-1.5 rounded-lg border p-3 text-sm">
            <p className="text-xs font-semibold text-muted-foreground">
              {r.reviewer ?? `Classmate ${n + 1}`} · {r.scores.join(" / ")}
            </p>
            <p className="whitespace-pre-wrap">{r.comment}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
