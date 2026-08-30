"use client";

/**
 * The frame every AgencyLevel visual sits in, plus the two or three primitives
 * they all share.
 *
 * ⚠️ THESE ARE DIAGRAMS, NOT SCREENSHOTS, and that distinction survived the
 * rebuild even though the visuals got much more graphic. Nothing here is a
 * pixel copy of the app: they borrow its SHAPES — a tab rail, a chat turn, a
 * page outline — at a size and flatness that could not be mistaken for a
 * capture. A fake screenshot in the band about trustworthiness is the wrong
 * object to put in the band about trustworthiness, and the Showcase carousel
 * above already shows the real product doing real work.
 *
 * ⚠️ NO NUMBERS THAT COULD BE READ AS RESULTS. "3.1x return" here would be a
 * performance claim with nothing behind it. The only figures allowed are counts
 * of things Blot looked at, which are illustrative and read as such.
 *
 * ⚠️ EVERY CARD IS THE SAME HEIGHT, AND THAT IS WHY THIS IS A FLEX COLUMN. The
 * four used to size to their own content — 275, 296, 181 and 234px — so the grey
 * box visibly grew and shrank as a reader moved down the list, which reads as
 * four unrelated objects rather than one panel showing four things. The wrapper
 * in AgencyLevel now sets a fixed height and this fills it.
 *
 * ⚠️ FILLING THE CARD IS THE CARD'S JOB, NOT THE CONTENT'S. The first attempt at
 * equal heights pushed flex-1 down into everything — list rows, photos, gaps —
 * so a three-item file list became three tall boxes and five checks spread over
 * 250px of nothing. Equal height was achieved and the composition was lost.
 *
 * The rule instead: content keeps its natural size and its own spacing, and the
 * BODY centres it in whatever height the card has. Slack is split top and bottom
 * where it reads as breathing room, rather than injected between the rows where
 * it reads as a stretched layout. `CardBody` below is that centring.
 */

// The body of a visual: takes the height the card has left, and centres the
// content in it at its natural size.
export function CardBody({ children, className = "" }) {
  return (
    <div className={`flex min-h-0 flex-1 flex-col justify-center ${className}`}>{children}</div>
  );
}
export function VisualCard({ caption, children, className = "" }) {
  return (
    <div className={`flex h-full flex-col rounded-xl bg-ink/[0.03] p-4 md:p-5 ${className}`}>
      {caption && (
        <p className="mb-3 shrink-0 text-[11px] font-medium uppercase tracking-wide text-slate">
          {caption}
        </p>
      )}
      {children}
    </div>
  );
}

// A labelled value on its own row. The workhorse of the old version, kept
// because two of the four visuals still have genuinely tabular content.
export function Rows({ items }) {
  return (
    <ul className="space-y-2">
      {items.map(({ k, v }) => (
        <li
          key={k}
          className="flex items-baseline justify-between gap-4 border-b border-ink/[0.06] pb-2 last:border-0 last:pb-0"
        >
          <span className="text-[13px] text-slate">{k}</span>
          <span className="text-right text-[13px] font-medium text-ink">{v}</span>
        </li>
      ))}
    </ul>
  );
}

// A small stated fact. `tone` is sage for something that passed and amber for
// something worth fixing — never red, because none of these are errors and a
// red dot on a landing page reads as a fault in the product showing it.
export function Dot({ tone = "slate" }) {
  const bg = tone === "good" ? "bg-sage" : tone === "warn" ? "bg-amber" : "bg-silver";
  return <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${bg}`} />;
}

export function Chip({ children, active = false }) {
  return (
    <span
      className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
        active ? "bg-card text-ink ring-1 ring-ink/[0.06]" : "text-slate"
      }`}
    >
      {children}
    </span>
  );
}
