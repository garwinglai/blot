"use client";

import { useEffect, useMemo, useState } from "react";
import PlanFieldModal from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/PlanFieldModal";
import { PLACEMENT_PLATFORMS, PLACEMENT_POSITIONS } from "@/lib/ads/plan/adSetEditTransforms";

const LABELS = {
  facebook: "Facebook",
  instagram: "Instagram",
  audience_network: "Audience Network",
  messenger: "Messenger",
};

// Read the stored positions for a platform. A missing / empty position key means
// "all positions" (Meta's default), so seed the editor with every option checked.
function seedPositions(adSet) {
  const t = adSet?.targeting || {};
  const seed = {};
  for (const p of PLACEMENT_PLATFORMS) {
    const all = PLACEMENT_POSITIONS[p].map((o) => o.key);
    const stored = t[`${p}_positions`];
    seed[p] = Array.isArray(stored) && stored.length ? stored.filter((k) => all.includes(k)) : all;
  }
  return seed;
}

/**
 * Per-ad-set placements. Advantage+ (automatic) lets Meta deliver across every
 * surface — its default and usually the best-performing. Manual restricts to the
 * platforms you pick, and within each platform you can narrow to specific
 * positions (feed, reels, stories…). Automatic is stored as no platforms; manual
 * needs at least one platform, each with at least one position.
 */
export default function AdSetPlacementsEditor({ isOpen, adSet, onClose, onSave }) {
  const stored = adSet?.targeting?.publisher_platforms;
  const initialManual = Array.isArray(stored) && stored.length > 0;
  const initialPlatforms = useMemo(
    () => (initialManual ? stored.filter((p) => PLACEMENT_PLATFORMS.includes(p)) : []),
    [initialManual, stored],
  );
  const initialPositions = useMemo(() => seedPositions(adSet), [adSet]);

  const [manual, setManual] = useState(initialManual);
  const [platforms, setPlatforms] = useState(initialPlatforms);
  const [positions, setPositions] = useState(initialPositions);
  useEffect(() => {
    if (!isOpen) return;
    setManual(initialManual);
    setPlatforms(initialPlatforms);
    setPositions(initialPositions);
  }, [isOpen, initialManual, initialPlatforms, initialPositions]);

  const togglePlatform = (p) =>
    setPlatforms((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));
  const togglePosition = (p, key) =>
    setPositions((cur) => {
      const list = cur[p] || [];
      const nextList = list.includes(key) ? list.filter((x) => x !== key) : [...list, key];
      return { ...cur, [p]: nextList };
    });

  // Every selected platform needs at least one position, else the ad set would
  // have no place to run.
  const eachPlatformHasPosition = platforms.every((p) => (positions[p] || []).length > 0);
  const canSave = !manual || (platforms.length > 0 && eachPlatformHasPosition);
  const changed =
    manual !== initialManual ||
    JSON.stringify([...platforms].sort()) !== JSON.stringify([...initialPlatforms].sort()) ||
    JSON.stringify(normalize(positions)) !== JSON.stringify(normalize(initialPositions));

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Placements"
      description="Where Meta shows this ad set. Advantage+ delivers everywhere and usually performs best. Restrict to specific platforms and positions only if you have a reason."
      onSave={() => onSave({ automatic: !manual, platforms, positions })}
      canSave={canSave && changed}
    >
      <div className="inline-flex rounded-md border border-slate/25 p-0.5 gap-0.5">
        <Toggle active={!manual} onClick={() => setManual(false)}>Advantage+ (automatic)</Toggle>
        <Toggle active={manual} onClick={() => setManual(true)}>Manual</Toggle>
      </div>

      {manual && (
        <div className="space-y-3 pt-1">
          {PLACEMENT_PLATFORMS.map((p) => {
            const on = platforms.includes(p);
            return (
              <div key={p} className="space-y-1.5">
                <label className="flex items-center gap-2.5 text-[13px] font-medium text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => togglePlatform(p)}
                    className="w-4 h-4 rounded border-slate/40 text-plum focus:ring-plum/30"
                  />
                  {LABELS[p]}
                </label>
                {on && (
                  <div className="ml-6 flex flex-wrap gap-x-4 gap-y-1.5">
                    {PLACEMENT_POSITIONS[p].map((pos) => (
                      <label key={pos.key} className="flex items-center gap-2 text-[12px] text-slate cursor-pointer">
                        <input
                          type="checkbox"
                          checked={(positions[p] || []).includes(pos.key)}
                          onChange={() => togglePosition(p, pos.key)}
                          className="w-3.5 h-3.5 rounded border-slate/40 text-plum focus:ring-plum/30"
                        />
                        {pos.label}
                      </label>
                    ))}
                    {(positions[p] || []).length === 0 && (
                      <p className="w-full text-[12px] text-apricot">Pick at least one position for {LABELS[p]}.</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {platforms.length === 0 && (
            <p className="text-[12px] text-apricot">Pick at least one platform, or switch to Advantage+.</p>
          )}
        </div>
      )}
    </PlanFieldModal>
  );
}

// Sorted copy for stable change-detection (order of clicks shouldn't count).
function normalize(positions) {
  const out = {};
  for (const p of PLACEMENT_PLATFORMS) out[p] = [...(positions[p] || [])].sort();
  return out;
}

function Toggle({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-[12px] px-2.5 py-1 rounded transition-colors ${
        active ? "bg-plum text-on-plum" : "text-slate hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}
