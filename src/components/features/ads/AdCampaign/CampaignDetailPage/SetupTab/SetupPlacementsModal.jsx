"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSeedOnOpen } from "@/hooks/ui/useSeedOnOpen";
import PlanFieldModal from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/PlanFieldModal";
import { PLACEMENT_PLATFORMS } from "@/lib/ads/plan/adSetEditTransforms";
import { revalidateAfterAction } from "@/components/features/chat/CampaignActionApprovalCard/revalidateAfterAction";

const LABELS = {
  facebook: "Facebook",
  instagram: "Instagram",
  audience_network: "Audience Network",
  messenger: "Messenger",
};

/**
 * Placements on a live ad set.
 *
 * ⚠️ Advantage+ is saved as all four platforms, never []. executeEditAdSet refuses an empty
 * publisher_platforms list, so an empty save would throw. Blot sends the same in chat.
 *
 * No position picker. executeEditAdSet sets the platform list only, so position checkboxes
 * would do nothing.
 *
 * A placement change restarts the ad set's learning phase. The modal warns, it does not block.
 */
export default function SetupPlacementsModal({ isOpen, adSet, onClose, onSaved }) {
  // The live shape is camelCase (services/meta/adsets/transform); the draft's is snake_case.
  const stored = adSet?.targeting?.publisherPlatforms;
  const initial = useMemo(() => {
    const list = Array.isArray(stored) ? stored.filter((p) => PLACEMENT_PLATFORMS.includes(p)) : [];
    // Meta returns NOTHING for an automatic ad set. That is every platform, not none.
    return list.length ? list : [...PLACEMENT_PLATFORMS];
  }, [stored]);

  const [platforms, setPlatforms] = useSeedOnOpen(isOpen, initial);

  const toggle = (p) =>
    setPlatforms((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));

  const isAutomatic = platforms.length === PLACEMENT_PLATFORMS.length;
  const wasAutomatic = initial.length === PLACEMENT_PLATFORMS.length;
  const changed = JSON.stringify([...platforms].sort()) !== JSON.stringify([...initial].sort());

  async function save() {
    const res = await fetch("/api/campaign-actions/execute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action_type: "edit_adset",
        entity_type: "adset",
        entity_id: adSet.id,
        params: { edit: "placements", publisher_platforms: platforms },
      }),
    });
    const data = await res.json();
    if (!res.ok || data.success === false) throw new Error(data.error || "Meta rejected the change.");
    revalidateAfterAction({ campaignId: data?.campaign_id, entityId: adSet.id });
    onSaved?.();
  }

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Placements"
      description="Where Meta shows this ad set. All four is Advantage+ — Meta moves budget between surfaces in real time, which usually costs less than picking by hand."
      onSave={save}
      canSave={changed && platforms.length > 0}
      saveLabel="Save to Meta"
    >
      <div className="space-y-2">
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
      </div>

      {platforms.length === 0 && (
        <p className="text-[12px] text-apricot">Pick at least one platform. An ad set with none has nowhere to run.</p>
      )}

      {changed && platforms.length > 0 && (
        <div className="rounded-md bg-slate/5 px-3 py-2.5 space-y-1.5">
          <p className="text-[13px] text-ink">
            {isAutomatic
              ? "Advantage+ — Meta places these ads wherever they perform best."
              : `Running on ${platforms.map((p) => LABELS[p]).join(", ")} only.`}
          </p>
          {wasAutomatic && !isAutomatic && (
            <p className="text-[12px] leading-relaxed text-slate">
              Narrowing from Advantage+ shrinks the auction Meta can buy in, which usually raises
              your cost per result. Worth it only if a placement is clearly wasting spend.
            </p>
          )}
          <p className="text-[12px] leading-relaxed text-slate">
            This restarts the ad set&apos;s learning phase, so delivery is rougher for a few days
            while Meta re-optimises. It changes your live campaign right away.
          </p>
        </div>
      )}
    </PlanFieldModal>
  );
}
