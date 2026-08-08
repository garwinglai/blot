"use client";

import { CHALLENGE } from "@/content/landing-v2";
import { fillAmounts } from "./challengeAmounts";
import ChallengeSection from "./ChallengeSection";

const { modal } = CHALLENGE;

// The deal: the promise, the money, then three sections — what you have to do,
// how it gets settled, and how to claim.
//
// Section headings sit a size ABOVE the body they introduce. At three sections
// the reader is navigating rather than reading straight through, and a heading
// that matches its body size leaves weight alone to mark the boundary, which
// isn't enough to find at a glance.
export default function ChallengeDetails() {
  const interval = modal.interval;

  return (
    <div>
      {/* Regular weight, not medium. The refund below is the hero; a bold
          two-line paragraph stacked on top of it made both shout and read as
          clutter. Carries the scope limit in its opening clause. */}
      <p className="text-sm leading-relaxed text-ink">{modal.promise}</p>

      {/* The refund stands alone. It is the number the whole offer turns on, so
          it doesn't get filed in a table with the requirements. */}
      <div className="mt-5 flex items-baseline justify-between gap-4 rounded-lg bg-sand px-4 py-3.5">
        <span className="text-sm text-slate">{modal.refundLabel}</span>
        <span className="text-right text-sm">
          {/* A step above the section headings, so the number the offer turns on
              is still the largest thing on the page. */}
          <span className="text-lg font-semibold text-ink">
            {fillAmounts(modal.refund, interval)}
          </span>{" "}
          <span className="text-slate">({modal.refundNote})</span>
        </span>
      </div>

      {/* Sits close enough to read as a caption on the refund above it — the
          rhythm from here down is 10px (caption), 20px (related), 32px (new
          section), so the spacing itself says how things group. */}
      <p className="mt-2.5 text-xs leading-relaxed text-slate">{modal.joinNote}</p>

      <ChallengeSection
        label={modal.rulesLabel}
        intro={modal.rulesIntro}
        rows={modal.rules}
        interval={interval}
        // The only numbered section: all three rules have to be met, and the
        // count says so. The other two list situations, not steps.
        numbered
      />

      <ChallengeSection
        label={modal.judgeLabel}
        intro={modal.judgeIntro}
        rows={modal.judge}
        interval={interval}
      />

      {/* Last, because it's what happens at the end of the term. */}
      <ChallengeSection
        label={modal.askLabel}
        intro={modal.askIntro}
        rows={modal.ask}
        interval={interval}
      />

      <div className="mt-5 space-y-1.5 border-t border-ink/10 pt-4">
        {modal.footnotes.map((note) => (
          <p key={note} className="text-xs leading-relaxed text-slate">
            {note}
          </p>
        ))}
      </div>
    </div>
  );
}
