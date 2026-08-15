"use client";

import { useState } from "react";
import { CHALLENGE } from "@/content/landing-v2";
import { SelectableChip } from "@/components/ui";
import { refundByPlan, DEFAULT_CHALLENGE_PLAN } from "./challengeAmounts";
import ChallengeSection from "./ChallengeSection";

const { modal } = CHALLENGE;

// The deal: the promise, the money, then two sections — what you have to do, and
// how it gets settled.
//
// There used to be a third, "How to get your refund", listing the claim step.
// That title now belongs to the steps themselves: claiming was one condition
// among five, and giving it its own section made the modal read as longer than
// the offer is complicated.
//
// Section headings sit a size ABOVE the body they introduce. The reader is
// navigating rather than reading straight through, and a heading that matches
// its body size leaves weight alone to mark the boundary, which isn't enough to
// find at a glance.
export default function ChallengeDetails() {
  const interval = modal.interval;
  // The picked plan reaches the rules table too, so "Ad spend" quotes the floor
  // for the plan on screen instead of both plans' floors joined by an "or".
  const [planId, setPlanId] = useState(DEFAULT_CHALLENGE_PLAN);
  const plans = refundByPlan(interval);
  const picked = plans.find((plan) => plan.id === planId) || plans[0];

  return (
    <div>
      {/* Regular weight, not medium. The refund below is the hero; a bold
          two-line paragraph stacked on top of it made both shout and read as
          clutter. */}
      <p className="text-sm leading-relaxed text-ink">{modal.promise}</p>

      {/* The refund stands alone. It is the number the whole offer turns on, so
          it doesn't get filed in a table with the requirements.

          Pick a plan, read one number. This was two columns for a moment, and
          before that "$299 or $599 (Light or Pro)" — both make the reader do the
          matching, and the two-column version doubled it again at the ad-spend
          rule further down. A switch turns the whole page of terms into the one
          plan they're actually considering. */}
      <div className="mt-5 rounded-lg bg-sand px-4 py-3.5">
        <div className="flex gap-2" role="group" aria-label={modal.planPickerLabel}>
          {plans.map((plan) => (
            <SelectableChip
              key={plan.id}
              label={plan.label}
              selected={plan.id === picked?.id}
              onClick={() => setPlanId(plan.id)}
            />
          ))}
        </div>

        <div className="mt-3 flex items-baseline justify-between gap-4">
          <span className="text-sm text-slate">{modal.refundLabel}</span>
          {/* A step above the section headings, so the number the offer turns on
              is still the largest thing on the page. */}
          <span className="text-lg font-semibold text-ink">{picked?.amount}</span>
        </div>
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
        planId={picked?.id}
        // The only numbered section: all five steps have to be met, and the
        // count says so. "How we check" lists the two cases a business falls
        // into, not steps to work through.
        numbered
      />

      <ChallengeSection
        label={modal.judgeLabel}
        intro={modal.judgeIntro}
        rows={modal.judge}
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
