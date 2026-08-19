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
    desc: `On only for an ad whose lines all fit the headline slot. Anything longer than about ${HEADLINE_SLOT_CHARS} characters would be cut off there, so those ads keep their copy where it was written.`,
  },
  {
    key: "on",
    title: "On for every ad",
    desc: "Meta may show any line in any slot. More combinations to learn from, and a long primary text can appear truncated as a headline.",
  },
  {
    key: "off",
    title: "Off for every ad",
    desc: "Every line stays in the slot it was written for. Meta still rotates the wordings you approved within each slot.",
  },
];

const KEY_TO_VALUE = { auto: null, on: true, off: false };

export function textPlacementKey(setting) {
  if (setting === true) return "on";
  if (setting === false) return "off";
  return "auto";
}

export function formatTextPlacement(setting) {
  if (setting === true) return "On for every ad";
  if (setting === false) return "Off for every ad";
  return "Blot decides per ad";
}

export default function TextPlacementEditor({ isOpen, onClose, setting, onSave }) {
  const current = textPlacementKey(setting);
  const [choice, setChoice] = useState(current);

  useEffect(() => {
    if (isOpen) setChoice(current);
  }, [isOpen, current]);

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Text placement"
      description="Whether Meta may show one of your lines in a different slot, such as your headline as the primary text. It never rewrites the words."
      onSave={() => onSave(KEY_TO_VALUE[choice])}
      canSave={choice !== current}
    >
      {CHOICES.map((c) => (
        <RadioCard
          key={c.key}
          selected={choice === c.key}
          onSelect={() => setChoice(c.key)}
          title={c.title}
          description={c.desc}
        />
      ))}
    </PlanFieldModal>
  );
}
