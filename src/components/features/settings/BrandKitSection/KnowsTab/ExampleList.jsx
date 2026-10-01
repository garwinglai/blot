"use client";

import { SkeletonBar } from "@/components/ui";

/**
 * The add drawer's examples, kept plain: a label and two lines of text. Read-only on purpose:
 * they show the shape of a good line, and a fact has to be the owner's own words and true, so
 * there is no way to copy one in. Falls back to the section's built-in pair (factKinds) when no
 * examples written for this business came back, so every section always shows two.
 */
export default function ExampleList({ examples, loading, fallback = [] }) {
  const lines = (examples.length ? examples : fallback).slice(0, 2);

  return (
    <section>
      <h3 className="text-xs font-medium text-slate">Examples</h3>
      {loading ? (
        <div className="mt-2 space-y-2" aria-label="Loading examples">
          <SkeletonBar className="h-3.5 w-full" />
          <SkeletonBar className="h-3.5 w-3/4" />
        </div>
      ) : (
        <ul className="mt-1.5 space-y-1.5">
          {lines.map((line) => (
            <li key={line} className="text-sm text-ink/70">{line}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
