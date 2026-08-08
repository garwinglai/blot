"use client";

import { CHALLENGE } from "@/content/landing-v2";
import { fillAmounts } from "./challengeAmounts";
import ChallengeSection from "./ChallengeSection";

const { modal } = CHALLENGE;

// One plan's deal: the promise, the money, then three sections — what you have
// to do, how it gets settled, and how to claim.
//
// Section headings sit a size ABOVE the body they introduce. At three sections
// the reader is navigating rather than reading straight through, and a heading
// that matches its body size leaves weight alone to mark the boundary, which
// isn't enough to find at a glance.
export default function ChallengeDetails({ tab }) {
  return (
    <div>
      {/* Carries the scope limit in its opening clause. The entry condition that
          applies to both plans lives above the tabs, in the modal. */}
      <p className="text-sm font-medium leading-relaxed text-ink">{tab.promise}</p>

      {/* The refund stands alone. It is the number the whole offer turns on, so
          it doesn't get filed in a table with the requirements. */}
      <div className="mt-4 flex items-baseline justify-between gap-4 rounded-lg bg-sand px-4 py-3">
        <span className="text-sm text-slate">{modal.refundLabel}</span>
        <span className="text-right text-sm">
          {/* A step above the section headings, so the number the offer turns on
              is still the largest thing on the page now that they've grown. */}
          <span className="text-lg font-semibold text-ink">
            {fillAmounts(tab.refund, tab.key)}
          </span>{" "}
          <span className="text-slate">({tab.refundNote})</span>
        </span>
      </div>

      <ChallengeSection
        label={modal.qualifyLabel}
        intro={modal.qualifyIntro}
        rows={tab.rules}
        interval={tab.key}
        // The only numbered section: all three rules have to be met, and the
        // count says so. The other two list situations, not steps.
        numbered
      />

      <ChallengeSection
        label={modal.judgeLabel}
        intro={modal.judgeIntro}
        rows={modal.judge}
        interval={tab.key}
      />

      {/* Last, because it's what happens at the end of the term. */}
      <ChallengeSection
        label={modal.askLabel}
        intro={modal.askIntro}
        rows={modal.ask}
        interval={tab.key}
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
