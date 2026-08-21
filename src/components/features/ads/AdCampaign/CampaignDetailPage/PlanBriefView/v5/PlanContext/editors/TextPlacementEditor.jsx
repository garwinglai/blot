"use client";

import { useEffect, useState } from "react";
import PlanFieldModal from "../PlanFieldModal";
import RadioCard from "./RadioCard";
import { HEADLINE_SLOT_CHARS } from "@/lib/ads/creative/textPlacement";

// Meta's "Optimize text per person". It does NOT write new copy — it shows a
// line Blot wrote for one slot in another, e.g. your headline as the primary
// text. Blot's call is per ad and comes from the copy's own length; this is the
// override.
const CHOICES = [
  {
    key: "auto",
    title: "Blot decides (recommended)",
    desc: `On only for an ad whose lines are all short enough for the headline slot. Meta can move a primary text into it, and anything past about ${HEADLINE_SLOT_CHARS} characters shows cut off there.`,
  },
  {
    key: "on",
    title: "On for every ad",
    desc: "Meta may show any line in any slot. More combinations to learn from, and a long primary text can show up cut off as a headline.",
  },
  {
    key: "off",
    title: "Off for every ad",
    desc: "Every line stays in the slot it was written for. Meta still rotates the wordings you approved within each slot.",
  },
];

const KEY_TO_VALUE = { auto: null, on: true, off: false };

export function textPlacementKey(placement) {
  if (placement?.setting === true) return "on";
  if (placement?.setting === false) return "off";
  return "auto";
}

// The row's value. A ruling by Blot reads as Blot's, not as the owner's — the
// difference matters because only the owner's choice overrides the length gate.
export function formatTextPlacement(placement) {
  const key = textPlacementKey(placement);
  if (key === "auto") return "Blot decides per ad";
  const who = placement?.decided_by === "user" ? "You" : "Blot";
  return key === "on" ? `${who} allowed it on every ad` : `${who} kept it off every ad`;
}

export default function TextPlacementEditor({ isOpen, onClose, placement, onSave }) {
  const current = textPlacementKey(placement);
  const [choice, setChoice] = useState(current);

  useEffect(() => {
    if (isOpen) setChoice(current);
      // Seeded on the OPEN transition only. Reacting to the value as well would
    // re-seed mid-edit when the previous save's revalidation lands, throwing
    // the owner's pick away — see hooks/ui/useSeedOnOpen.
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const blotSaid = placement?.decided_by === "blot" && placement?.reason ? placement.reason : null;

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Optimize text per person"
      description="In Meta's words: turn on this feature to improve ad performance. When there is potential for performance improvement, allow text to swap between fields, such as showing your headline as primary text. It moves the words you wrote. It never writes new ones."
      onSave={() => onSave(KEY_TO_VALUE[choice])}
      canSave={choice !== current}
    >
      {blotSaid && (
        <p className="text-[12px] text-slate bg-plum/5 border border-plum/20 rounded-md px-3 py-2">
          Blot&rsquo;s call for this campaign: {blotSaid}
        </p>
      )}
      {CHOICES.map((c) => (
        <RadioCard
          key={c.key}
          selected={choice === c.key}
          onSelect={() => setChoice(c.key)}
          title={c.title}
          description={c.desc}
        />
      ))}
      {/* ⚠️ The one place the owner outranks the length check. Say so, rather
          than letting them find a truncated headline on the live ad. */}
      {choice === "on" && (
        <p className="text-[12px] text-apricot bg-apricot/10 border border-apricot/30 rounded-md px-3 py-2">
          This overrides Blot&rsquo;s length check. An ad whose primary text runs past about {HEADLINE_SLOT_CHARS} characters can show up cut off in the headline slot.
        </p>
      )}
    </PlanFieldModal>
  );
}
