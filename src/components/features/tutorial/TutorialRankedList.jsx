"use client";

/**
 * The three ways to get an ad, best first.
 *
 * A plain list, not cards. Nothing here is clickable, and bordered boxes in the
 * walkthrough read as things to click.
 *
 * An <ol> with visible numbers, because the rank is the content.
 *
 * The `formula` (a time like "10 to 15 min") sits on the title's row, since the
 * times are what the owner compares.
 */
export default function TutorialRankedList({ items }) {
  return (
    <ol className="my-3 flex flex-col gap-3">
      {items.map((item, i) => (
        <li key={item.title} className="flex gap-2.5">
          <span className="mt-px shrink-0 text-[13px] font-semibold tabular-nums text-plum">
            {i + 1}.
          </span>
          <div className="min-w-0 flex-1">
            {/* `items-baseline`, not `items-center`. The two sit at different
                sizes, and centring floats the smaller one off the title's line. */}
            <div className="flex items-baseline justify-between gap-3">
              <p className="min-w-0 text-[14px] font-medium text-ink">{item.title}</p>
              {/* Optional. Not every ranked list has times, and an empty element
                  would leave a gap in every row. */}
              {item.formula && (
                <span className="shrink-0 whitespace-nowrap font-mono text-[11px] text-plum">
                  {item.formula}
                </span>
              )}
            </div>
            {item.body && (
              <p className="mt-0.5 text-[13px] leading-relaxed text-slate">{item.body}</p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
