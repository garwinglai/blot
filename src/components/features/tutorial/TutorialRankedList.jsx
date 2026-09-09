"use client";

/**
 * The three ways to get an ad, best first.
 *
 * ⚠️ A LIST, NOT THREE CARDS. It was cards — bordered, filled, sitting in a
 * column exactly like the checkable task rows two inches below them — and it
 * read as three things to click. Nothing here is clickable; it is Blot
 * explaining a ranking. Bordered boxes in a walkthrough are a promise of
 * interactivity, and spending that promise on prose makes the real rows less
 * legible.
 *
 * ⚠️ THE RANK IS THE CONTENT, WHICH IS WHY IT IS AN <ol> AND THE NUMBERS SHOW.
 * This is the one place Blot tells the owner that their own inputs decide the
 * output. A bulleted list of three equal-looking options says the opposite.
 *
 * The `formula` line is deliberately not prose: "reference ad + your product
 * photo + your angle" is a recipe someone can follow tomorrow, and it reads
 * faster than the sentence explaining it.
 */
export default function TutorialRankedList({ items }) {
  return (
    <ol className="my-3 flex flex-col gap-3">
      {items.map((item, i) => (
        <li key={item.title} className="flex gap-2.5">
          <span className="mt-px shrink-0 text-[13px] font-semibold tabular-nums text-plum">
            {i + 1}.
          </span>
          <div className="min-w-0">
            <p className="text-[14px] font-medium text-ink">{item.title}</p>
            <p className="mt-0.5 font-mono text-[11px] leading-relaxed text-plum">{item.formula}</p>
            <p className="mt-0.5 text-[13px] leading-relaxed text-slate">{item.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
