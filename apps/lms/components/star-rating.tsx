import { Star } from "lucide-react";

import { starFill } from "@/lib/reviews";

/** Five stars filled to `value` (e.g. 4.3), Udemy-style amber. */
export function StarRating({ value, className = "h-4 w-4" }: { value: number; className?: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={`Rated ${value.toFixed(1)} out of 5`}>
      {starFill(value).map((fill, i) => (
        <span key={i} className="relative inline-block">
          <Star className={`${className} text-amber-400`} aria-hidden />
          {fill > 0 ? (
            <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
              <Star className={`${className} fill-amber-400 text-amber-400`} aria-hidden />
            </span>
          ) : null}
        </span>
      ))}
    </span>
  );
}
