"use client";

import { useState } from "react";

/**
 * Five stars, one tap. Hover previews the value so the target is obvious
 * before committing, which is the difference between a one-tap rating and a
 * misclick the user has to correct.
 */
export default function StarRating({ value, onChange, disabled }) {
  const [hovered, setHovered] = useState(0);
  const shown = hovered || value;

  return (
    <div className="flex gap-1" role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          role="radio"
          aria-checked={value === star}
          aria-label={`${star} star${star === 1 ? "" : "s"}`}
          disabled={disabled}
          onClick={() => onChange(star)}
          onMouseEnter={() => setHovered(star)}
          onMouseLeave={() => setHovered(0)}
          className="p-0.5 transition-transform hover:scale-110 disabled:cursor-default disabled:hover:scale-100"
        >
          <svg
            viewBox="0 0 20 20"
            className={`w-5 h-5 ${star <= shown ? "fill-amber-400" : "fill-neutral-200 dark:fill-neutral-700"}`}
          >
            <path d="M10 1.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L1.5 7.7l5.9-.9L10 1.5z" />
          </svg>
        </button>
      ))}
    </div>
  );
}
