"use client";

import { useEffect, useMemo, useState } from "react";
import PlanFieldModal from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/PlanFieldModal";
import { PLACEMENT_PLATFORMS } from "@/lib/ads/plan/adSetEditTransforms";

const LABELS = {
  facebook: "Facebook",
  instagram: "Instagram",
  audience_network: "Audience Network",
  messenger: "Messenger",
};

/**
 * Per-ad-set placements. Advantage+ (automatic) lets Meta deliver across every
 * surface — its default and usually the best-performing. Manual restricts to the
 * platforms you pick (positions stay automatic within each). Automatic is stored
 * as no platforms; manual needs at least one.
 */
export default function AdSetPlacementsEditor({ isOpen, adSet, onClose, onSave }) {
  const stored = adSet?.targeting?.publisher_platforms;
  const initialManual = Array.isArray(stored) && stored.length > 0;
  const initialPlatforms = useMemo(() => (initialManual ? stored.filter((p) => PLACEMENT_PLATFORMS.includes(p)) : []), [initialManual, stored]);

  const [manual, setManual] = useState(initialManual);
  const [platforms, setPlatforms] = useState(initialPlatforms);
  useEffect(() => {
    if (!isOpen) return;
    setManual(initialManual);
    setPlatforms(initialPlatforms);
  }, [isOpen, initialManual, initialPlatforms]);

  const toggle = (p) => setPlatforms((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));

  const canSave = !manual || platforms.length > 0;
  const changed = manual !== initialManual || JSON.stringify([...platforms].sort()) !== JSON.stringify([...initialPlatforms].sort());

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Placements"
      description="Where Meta shows this ad set. Advantage+ delivers everywhere and usually performs best. Restrict to specific platforms only if you have a reason."
      onSave={() => onSave({ automatic: !manual, platforms })}
      canSave={canSave && changed}
    >
      <div className="inline-flex rounded-md border border-slate/25 p-0.5 gap-0.5">
        <Toggle active={!manual} onClick={() => setManual(false)}>Advantage+ (automatic)</Toggle>
        <Toggle active={manual} onClick={() => setManual(true)}>Manual</Toggle>
      </div>

      {manual && (
        <div className="space-y-2 pt-1">
          {PLACEMENT_PLATFORMS.map((p) => (
            <label key={p} className="flex items-center gap-2.5 text-[13px] text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={platforms.includes(p)}
                onChange={() => toggle(p)}
                className="w-4 h-4 rounded border-slate/40 text-plum focus:ring-plum/30"
              />
              {LABELS[p]}
            </label>
          ))}
          {platforms.length === 0 && (
            <p className="text-[12px] text-apricot">Pick at least one platform, or switch to Advantage+.</p>
          )}
        </div>
      )}
    </PlanFieldModal>
  );
}

function Toggle({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-[12px] px-2.5 py-1 rounded transition-colors ${
        active ? "bg-plum text-cream" : "text-slate hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}
