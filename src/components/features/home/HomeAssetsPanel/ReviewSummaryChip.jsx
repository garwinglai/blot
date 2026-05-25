"use client";

import { StarIcon } from "@heroicons/react/24/solid";
import { StarIcon as StarOutlineIcon } from "@heroicons/react/24/outline";

/**
 * Inline star + review-count chip rendered next to the product name in
 * ProductRow. Clickable — opens the ProductReviewsPanel for this product.
 *
 * Empty state: "+ Add reviews" — subtle plum text that invites the user
 * to start typing. Reveals on row hover so it doesn't add visual noise
 * to products that aren't being looked at.
 *
 * Populated: filled stars to the rating (rounded), gray stars for the
 * rest, then "{count}" suffix. Same row hover.
 */
export default function ReviewSummaryChip({ summary, onClick }) {
  const count = summary?.count || 0;
  const avg = summary?.avg_rating || 0;

  if (count === 0) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="text-[10px] text-plum/70 hover:text-plum hover:underline whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity"
        title="Add reviews"
      >
        + Add reviews
      </button>
    );
  }

  // Round to nearest .5 for half-star rendering would be nicer but heroicons
  // doesn't ship a half-star — round to nearest int for filled count.
  const filled = Math.round(avg);
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 text-[10px] text-slate/70 hover:text-plum transition-colors whitespace-nowrap"
      title={`${avg.toFixed(1)} of 5 from ${count} review${count === 1 ? "" : "s"}`}
    >
      <span className="inline-flex items-center">
        {[1, 2, 3, 4, 5].map((i) =>
          i <= filled ? (
            <StarIcon key={i} className="w-2.5 h-2.5 text-apricot" />
          ) : (
            <StarOutlineIcon key={i} className="w-2.5 h-2.5 text-slate/30" />
          )
        )}
      </span>
      <span className="font-medium">{avg.toFixed(1)}</span>
      <span className="text-slate/50">· {count}</span>
    </button>
  );
}
