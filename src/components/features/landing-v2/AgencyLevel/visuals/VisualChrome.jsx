"use client";

/**
 * The frame every AgencyLevel visual sits in, plus the one primitive still
 * shared between them.
 *
 * ⚠️ IT HELD A ROW TABLE AND A CHIP AND NOW IT DOES NOT. Both went unused the
 * moment the four visuals stopped being lists — a photograph, a brand board, a
 * structure diagram and a chart share a frame and nothing else. A primitive kept
 * alive for a caller that no longer exists is the next person's wrong guess
 * about how these are supposed to be built.
 *
 * ⚠️ THESE ARE DIAGRAMS, NOT SCREENSHOTS, and the distinction has now survived
 * two rebuilds, the second of which cut the prose out of three of the four. Nothing here is a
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
 * ⚠️ NO h-full ON THE CARD, AND THAT IS NOT AN OVERSIGHT. It carried one for as
 * long as the wrapper had a fixed height. Once AgencyLevel started measuring and
 * animating instead, `height: 100%` resolved against a wrapper whose height was
 * itself derived from this card — so the card asked the box how tall to be while
 * the box was asking the card, and the whole thing settled at 54px: the caption
 * and the padding, with CardBody's flex-1 collapsed to nothing. The card sizes
 * to its content; the box follows it, never the reverse.
 *
 * ⚠️ THE HISTORY BELOW IS KEPT BECAUSE THE FAILURE IS INSTRUCTIVE. The
 * four used to size to their own content, so the grey box visibly grew and shrank
 * as a reader moved down the list, which reads as four unrelated objects rather
 * than one panel showing four things. The wrapper in AgencyLevel sets a fixed
 * height and this fills it. ⚠️ THAT RESERVE IS NOW LARGER THAN IT NEEDS TO BE:
 * the cards lost most of their words and none of them has been re-measured in a
 * browser since. See the measurement note in AgencyLevel.jsx before touching it.
 *
 * ⚠️ FILLING THE CARD IS THE CARD'S JOB, NOT THE CONTENT'S. The first attempt at
 * equal heights pushed flex-1 down into everything — list rows, photos, gaps —
 * so a three-item file list became three tall boxes and five checks spread over
 * 250px of nothing. Equal height was achieved and the composition was lost.
 *
 * The rule instead: content keeps its natural size and its own spacing, and the
 * BODY lets the slack fall at the BOTTOM. `CardBody` below is that alignment.
 *
 * ⚠️ justify-start, NOT justify-center, AND IT IS A SET-WIDE DECISION. Centring
 * splits the spare height above and below, so each card began at a different
 * distance from its own caption — and because the four differ in height by up to
 * 130px, the content visibly jumped up and down the box as a reader moved down
 * the list. Every card now starts on the same line under its caption and the
 * slack collects at the foot, which is the quiet place for it. A visual that
 * wants to fill the height should stretch (see VoiceVisual's photo column), not
 * float in the middle.
 */

// The body of a visual: takes the height the card has left, and centres the
// content in it at its natural size.
export function CardBody({ children, className = "" }) {
  return (
    <div className={`flex min-h-0 flex-1 flex-col justify-start ${className}`}>{children}</div>
  );
}
export function VisualCard({ caption, children, className = "" }) {
  return (
    <div className={`flex flex-col rounded-xl bg-ink/[0.03] p-4 md:p-5 ${className}`}>
      {caption && (
        <p className="mb-3 shrink-0 text-[11px] font-medium uppercase tracking-wide text-slate">
          {caption}
        </p>
      )}
      {children}
    </div>
  );
}

// A small stated fact. `tone` is sage for something that passed and amber for
// something worth fixing — never red, because none of these are errors and a
// red dot on a landing page reads as a fault in the product showing it.
export function Dot({ tone = "slate" }) {
  const bg = tone === "good" ? "bg-sage" : tone === "warn" ? "bg-amber" : "bg-silver";
  return <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${bg}`} />;
}
