"use client";

import { useEffect, useState } from "react";
import PlanFieldModal from "../PlanFieldModal";
import RadioCard from "./RadioCard";

// Audience editor — Advantage+ on/off. v5's only audience lever in the
// brief; detailed interest/behavior targeting isn't exposed here (lives in
// a future Advanced surface). Save fans the boolean across every ad set
// via buildAdvantageAudienceUpdate. Customer-list attachment stays its own
// inline control in the Audience row, not part of this toggle.
export default function AudienceEditor({ isOpen, onClose, currentEnabled, onSave }) {
  const [enabled, setEnabled] = useState(currentEnabled);

  useEffect(() => {
    if (isOpen) setEnabled(currentEnabled);
  }, [isOpen, currentEnabled]);

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Audience"
      description="How Meta decides who sees your ads."
      onSave={() => onSave(enabled)}
      canSave={enabled !== currentEnabled}
    >
      <RadioCard
        selected={enabled === true}
        onSelect={() => setEnabled(true)}
        title="Advantage+ audience"
        description="Meta finds buyers automatically across its whole network. Recommended for most campaigns."
      />
      <RadioCard
        selected={enabled === false}
        onSelect={() => setEnabled(false)}
        title="Defined audience"
        description="Stick to your seed audience and any attached customer lists, without Meta's automatic expansion."
      />
    </PlanFieldModal>
  );
}
