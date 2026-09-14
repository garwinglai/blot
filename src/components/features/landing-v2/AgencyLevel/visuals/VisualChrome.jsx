"use client";

/**
 * The frame every AgencyLevel visual sits in, plus the primitives shared
 * between them.
 *
 * ⚠️ Diagrams, not screenshots. Nothing here is a pixel copy of the app: they
 * borrow its shapes (a tab rail, a chat turn, a page outline) at a size and
 * flatness that could not be mistaken for a capture. A fake screenshot in the
 * band about trustworthiness is the wrong object for it.
 *
 * ⚠️ No numbers that could be read as results. A stat like "3.1x return" here
 * would be a performance claim with nothing behind it. The only figures
 * allowed are counts of things Blot looked at.
 *
 * Content keeps its natural size and its own spacing. `CardBody` lets the
 * slack fall at the bottom (justify-start, not justify-center), so every card
 * starts its content on the same line under the caption even though the four
 * differ in height. A visual that wants to fill the height should stretch
 * instead (see VoiceVisual's photo column).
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
