"use client";

import { useEffect, useState } from "react";
import { ChoiceModal } from "@/components/ui";
import { adSetNavLabel } from "@/lib/ads/plan/naming";
import { getAdSets } from "@/lib/ads/plan/adSetAccessors";

/**
 * "Add more" — an ad set, or an ad.
 *
 * An ad needs a second question, because an ad belongs to an ad set and the
 * campaign may have several. With exactly one set there is nothing to ask, so
 * the step is skipped rather than shown as a list of one.
 *
 * The right column explains the trade-off each choice carries, which is the
 * real reason this is a modal rather than two buttons: another ad set splits
 * the budget across a second audience, another ad splits the same ad set's
 * budget one more way. Both are cheap to click and neither is free.
 */
export default function AddMoreModal({ isOpen, planData, onCancel, onAddAdSet, onAddAd, busy, error }) {
  const adSets = getAdSets(planData);
  const [step, setStep] = useState("what");
  const [what, setWhat] = useState(null);
  const [adSetIndex, setAdSetIndex] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    setStep("what");
    setWhat(null);
    setAdSetIndex(null);
  }, [isOpen]);

  const options = [
    {
      key: "adset",
      label: "Ad set",
      detail: {
        heading: "Ad set",
        body: "A second audience, region, or destination to test against the first. It shares the campaign's budget, so each set gets less — worth it when the two are genuinely different bets, not two names for the same one.",
        goodFor: ["A different audience", "A different region", "A separate budget split"],
      },
    },
    {
      key: "ad",
      label: "Ad",
      detail: {
        heading: "Ad",
        body: "Another creative inside an ad set you already have. The ad set's budget splits one more way, so every ad in it gets less spend to prove itself. Add one when it tests a reason to buy that none of the others cover.",
        goodFor: ["A new angle", "A different format", "A second hook"],
      },
    },
  ];

  function handleContinue() {
    if (what === "adset") return onAddAdSet();
    // One ad set means there is nothing to pick — don't ask a question with one
    // answer.
    if (adSets.length <= 1) return onAddAd(0);
    if (step === "what") return setStep("which");
    if (adSetIndex != null) return onAddAd(adSetIndex);
  }

  if (step === "which") {
    return (
      <ChoiceModal
        isOpen={isOpen}
        title="Which ad set does it join?"
        description="The ad runs to this set's audience, region, and destination."
        options={adSets.map((a, i) => ({
          key: String(i),
          label: adSetNavLabel(a, i, { planData }),
          detail: {
            heading: adSetNavLabel(a, i, { planData }),
            body: "The new ad box appears under this set, empty and ready to build.",
          },
        }))}
        value={adSetIndex == null ? null : String(adSetIndex)}
        onChange={(k) => setAdSetIndex(Number(k))}
        onCancel={onCancel}
        onContinue={handleContinue}
        continueLabel="Add ad"
        busy={busy}
        error={error}
      />
    );
  }

  return (
    <ChoiceModal
      isOpen={isOpen}
      title="What do you want to add?"
      options={options}
      value={what}
      onChange={setWhat}
      onCancel={onCancel}
      onContinue={handleContinue}
      continueLabel={what === "ad" && adSets.length > 1 ? "Continue" : "Add"}
      busy={busy}
      error={error}
      detailPlaceholder="Pick one to see what it costs the campaign."
    />
  );
}
