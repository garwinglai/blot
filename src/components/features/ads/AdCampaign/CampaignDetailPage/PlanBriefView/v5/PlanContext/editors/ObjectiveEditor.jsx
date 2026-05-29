"use client";

import { useEffect, useState } from "react";
import PlanFieldModal from "../PlanFieldModal";
import RadioCard from "./RadioCard";

// Objective editor — the campaign objective. Changing it cascades: the
// optimization event has to be re-derived for the new objective (Sales →
// Purchase, Leads → Lead, etc.), so the save path pairs this with the
// PATCH `regenerate: ["goal"]` flag. Sales/Leads also require a pixel —
// the brief surfaces that separately.
const OBJECTIVES = [
  { key: "OUTCOME_SALES", label: "Sales", desc: "Drive purchases or conversions on your site. Needs a pixel." },
  { key: "OUTCOME_LEADS", label: "Leads", desc: "Collect contact info through forms or messages. Needs a pixel." },
  { key: "OUTCOME_TRAFFIC", label: "Traffic", desc: "Send the most people to your site or landing page." },
  { key: "OUTCOME_AWARENESS", label: "Awareness", desc: "Reach the most people for the lowest cost." },
  { key: "OUTCOME_ENGAGEMENT", label: "Engagement", desc: "Get more messages, video views, or post interactions." },
];

export default function ObjectiveEditor({ isOpen, onClose, currentObjective, onSave }) {
  const [objective, setObjective] = useState(currentObjective || "OUTCOME_SALES");

  useEffect(() => {
    if (isOpen) setObjective(currentObjective || "OUTCOME_SALES");
  }, [isOpen, currentObjective]);

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Objective"
      description="What you want the campaign to achieve. Changing this re-derives the optimization event to match."
      onSave={() => onSave(objective)}
      canSave={!!objective && objective !== currentObjective}
    >
      {OBJECTIVES.map((o) => (
        <RadioCard
          key={o.key}
          selected={objective === o.key}
          onSelect={() => setObjective(o.key)}
          title={o.label}
          description={o.desc}
        />
      ))}
    </PlanFieldModal>
  );
}
