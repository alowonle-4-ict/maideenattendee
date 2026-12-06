// Course rating helpers (tested in reviews.test.ts).

export type RatingRow = {
  average: number | string | null;
  total: number;
  stars1: number;
  stars2: number;
  stars3: number;
  stars4: number;
  stars5: number;
};

export type RatingSummary = {
  average: number;
  total: number;
  /** Five down to one star: how many ratings and their share in whole percent. */
  bars: { stars: number; count: number; percent: number }[];
};

/** The database's rating row as display numbers; null when nobody has rated yet. */
export function summarizeRating(row: RatingRow | null | undefined): RatingSummary | null {
  if (!row || !row.total) return null;
  const counts = [row.stars5, row.stars4, row.stars3, row.stars2, row.stars1];
  return {
    average: Number(row.average ?? 0),
    total: row.total,
    bars: counts.map((count, i) => ({ stars: 5 - i, count, percent: Math.round((count / row.total) * 100) })),
  };
}

/** How full each of the five stars is (0-1) for an average like 4.3. */
export function starFill(average: number): number[] {
  return [0, 1, 2, 3, 4].map((i) => Math.min(1, Math.max(0, average - i)));
}

export const RATING_WORDS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"] as const;

export function ratingsLabel(total: number): string {
  return `${total.toLocaleString("en-GB")} rating${total === 1 ? "" : "s"}`;
}
