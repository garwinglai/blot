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
 * The `formula` line is deliberately not prose: "10 to 15 min" is a number
 * somebody can plan around, and it reads faster than the sentence explaining it.
 *
 * ⚠️ IT SHARES THE ROW WITH THE TITLE RATHER THAN SITTING UNDER IT. Three ways to
 * get a campaign, each two lines tall, made a nine-line block out of three short
 * facts — and the times are what the owner is comparing, so stacking them put the
 * comparison in a column they had to hop down. Owner's call 2026-09-10.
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
            {/* ⚠️ `items-baseline`, NOT `items-center`. The two sit at different
                sizes, and centring them floats the smaller one off the line of
                type the title sets. */}
            <div className="flex items-baseline justify-between gap-3">
              <p className="min-w-0 text-[14px] font-medium text-ink">{item.title}</p>
              {/* ⚠️ OPTIONAL, BECAUSE NOT EVERY RANKED LIST IS A RECIPE. The
                  campaign list pairs each option with what it costs in minutes;
                  the intro's "three things I do well" is just three things, and an
                  always-rendered empty element left a gap in every row. */}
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
