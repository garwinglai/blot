"use client";

import { useMemo } from "react";
import { useSeedOnOpen } from "@/hooks/ui/useSeedOnOpen";
import { SettingsDrawer, OptionList } from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import {
  PLACEMENT_PLATFORMS, PLACEMENT_POSITIONS, PLACEMENT_REQUIRES, placementRequirementMet,
} from "@/lib/ads/plan/adSetEditTransforms";

const LABELS = {
  facebook: "Facebook",
  instagram: "Instagram",
  threads: "Threads",
  audience_network: "Audience Network",
  messenger: "Messenger",
};

const MODES = [
  {
    value: "automatic",
    label: "Advantage+ placements",
    description: "Meta delivers wherever the result is cheapest that hour — Feed, Reels, Stories, Marketplace and the rest.",
  },
  {
    value: "manual",
    label: "Manual placements",
    description: "Pick the surfaces yourself. It costs reach and rarely pays it back, but it is the only way to keep an ad off a placement its creative was never made for.",
  },
];

// A missing / empty position key means "all positions" (Meta's default), so the
// editor opens with every option checked rather than none.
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
 * Per-ad-set placements: the choice AND, when it is manual, the surfaces — one
 * panel, asked once.
 *
 * ⚠️ IT USED TO BE ASKED TWICE, AND THE SECOND ASK CONTRADICTED THE FIRST. The
 * settings row offered Advantage+ or Manual; picking Manual saved nothing and
 * opened this editor, which seeded itself from the STORED value — so the panel
 * came up showing "Advantage+" selected, one click after the owner chose Manual,
 * with no checkboxes in sight. A second question about a decision already made
 * is redundant even when it agrees; when it disagrees it reads as a bug.
 *
 * Automatic is stored as no platforms; manual needs at least one platform, each
 * with at least one position, or the ad set would have nowhere to run.
 */
export default function AdSetPlacementsEditor({ isOpen, adSet, onClose, onSave }) {
  const stored = adSet?.targeting?.publisher_platforms;
  const storedManual = Array.isArray(stored) && stored.length > 0;
  const seed = useMemo(() => ({
    manual: storedManual,
    platforms: storedManual ? stored.filter((p) => PLACEMENT_PLATFORMS.includes(p)) : [],
    positions: seedPositions(adSet),
  }), [storedManual, stored, adSet]);

  const [draft, setDraft] = useSeedOnOpen(isOpen, seed);
  const { manual, platforms, positions } = draft;

  const setMode = (mode) => setDraft({ ...draft, manual: mode === "manual" });
  const togglePlatform = (p) => setDraft({
    ...draft,
    platforms: platforms.includes(p) ? platforms.filter((x) => x !== p) : [...platforms, p],
  });
  const togglePosition = (p, key) => {
    const list = positions[p] || [];
    setDraft({
      ...draft,
      positions: { ...positions, [p]: list.includes(key) ? list.filter((x) => x !== key) : [...list, key] },
    });
  };

  const everyPlatformHasPosition = platforms.every((p) => (positions[p] || []).length > 0);
  // Meta's own combination rules, said before the save rather than reported by a
  // failed launch. A rule only bites when the placement it governs is running.
  const unmet = PLACEMENT_REQUIRES.filter((rule) => {
    if (!manual || !platforms.includes(rule.platform)) return false;
    const list = positions[rule.platform] || [];
    const running = list.length === 0 || list.includes(rule.position);
    return running && !placementRequirementMet(rule, platforms, positions);
  });

  return (
    <SettingsDrawer
      isOpen={isOpen}
      onClose={onClose}
      title="Placements"
      description="Where Meta shows this ad set. Advantage+ delivers everywhere and usually performs best."
      onSave={() => onSave({ automatic: !manual, platforms, positions })}
      canSave={!manual || (platforms.length > 0 && everyPlatformHasPosition && unmet.length === 0)}
    >
      <OptionList value={manual ? "manual" : "automatic"} options={MODES} onSelect={setMode} />

      {manual && (
        <div className="mt-4 space-y-3 border-t border-hairline pt-4">
          {PLACEMENT_PLATFORMS.map((p) => (
            <div key={p} className="space-y-1.5">
              <label className="flex cursor-pointer items-center gap-2.5 text-[13px] font-medium text-ink">
                <input
                  type="checkbox"
                  checked={platforms.includes(p)}
                  onChange={() => togglePlatform(p)}
                  className="h-4 w-4 rounded border-slate/40 text-plum focus:ring-plum/30"
                />
                {LABELS[p]}
              </label>
              {platforms.includes(p) && (
                <div className="ml-6 flex flex-wrap gap-x-4 gap-y-1.5">
                  {PLACEMENT_POSITIONS[p].map((pos) => (
                    <label key={pos.key} className="flex cursor-pointer items-center gap-2 text-[12px] text-slate">
                      <input
                        type="checkbox"
                        checked={(positions[p] || []).includes(pos.key)}
                        onChange={() => togglePosition(p, pos.key)}
                        className="h-3.5 w-3.5 rounded border-slate/40 text-plum focus:ring-plum/30"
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
          ))}
          {platforms.length === 0 && (
            <p className="text-[12px] text-apricot">Pick at least one platform, or switch to Advantage+.</p>
          )}
          {unmet.map((rule) => (
            <p key={rule.position} className="text-[12px] text-apricot">{rule.why}</p>
          ))}
        </div>
      )}
    </SettingsDrawer>
  );
}
