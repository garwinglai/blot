"use client";

import { useEffect, useState } from "react";
import PlanFieldModal from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/PlanFieldModal";
import RadioCard from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/editors/RadioCard";
import { ATTRIBUTION_PRESETS, attributionKey } from "@/lib/ads/plan/attributionPresets";

/**
 * Per-ad-set attribution window — how long after a click or view Meta credits a
 * conversion. Blot's default (7-day click, 1-day view) fits most; shorter windows
 * attribute more conservatively. Only shown for conversion ad sets.
 */
export default function AdSetAttributionEditor({ isOpen, adSet, onClose, onSave }) {
  const current = attributionKey(adSet?.attribution_window);
  const [key, setKey] = useState(current);

  useEffect(() => {
    if (isOpen) setKey(attributionKey(adSet?.attribution_window));
  }, [isOpen, adSet?.attribution_window]);

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Attribution window"
      description="How long after someone clicks or views your ad Meta counts a conversion. This changes reporting, not who sees the ad."
      onSave={() => onSave(key)}
      canSave={key !== current}
    >
      {Object.entries(ATTRIBUTION_PRESETS).map(([k, preset]) => (
        <RadioCard
          key={k}
          selected={key === k}
          onSelect={() => setKey(k)}
          title={preset.label}
          description={preset.description}
        />
      ))}
    </PlanFieldModal>
  );
}
