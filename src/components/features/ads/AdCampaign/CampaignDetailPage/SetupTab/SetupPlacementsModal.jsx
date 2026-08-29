"use client";

import { useEffect, useMemo, useState } from "react";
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
 * Placements on a LIVE ad set.
 *
 * ⚠️ ALL FOUR PLATFORMS IS HOW THIS PRODUCT SPELLS "ADVANTAGE+", and the modal has to spell
 * it the same way. The edit_adset executor REFUSES an empty publisher_platforms list, and
 * the chat tool's own contract says "all four = Advantage+ (automatic)". Offering an
 * Advantage+ switch that sent [] would throw on save — so automatic is the all-four preset
 * here too, matching what Blot does when it makes this change in chat. (On Meta, listing all
 * four is not byte-identical to omitting the field, which is what true automatic is; this is
 * the product's existing convention and one place is not where to fork it.)
 *
 * ⚠️ NO POSITION PICKER, UNLIKE THE DRAFT'S EDITOR. The draft stores positions in plan_data
 * and push applies them; executeEditAdSet sets the PLATFORM list only, and merely drops
 * position keys belonging to platforms you removed. Position checkboxes here would be
 * controls that quietly do nothing.
 *
 * ⚠️ A PLACEMENT CHANGE RESTARTS THE AD SET'S LEARNING PHASE. Meta treats it as a
 * significant edit. Named on the way in, never blocked.
 */
export default function SetupPlacementsModal({ isOpen, adSet, onClose, onSaved }) {
  // The live shape is camelCase (services/meta/adsets/transform); the draft's is snake_case.
  const stored = adSet?.targeting?.publisherPlatforms;
  const initial = useMemo(() => {
    const list = Array.isArray(stored) ? stored.filter((p) => PLACEMENT_PLATFORMS.includes(p)) : [];
    // Meta returns NOTHING for an automatic ad set. That is every platform, not none.
    return list.length ? list : [...PLACEMENT_PLATFORMS];
  }, [stored]);

  const [platforms, setPlatforms] = useState(initial);
  useEffect(() => { if (isOpen) setPlatforms(initial); }, [isOpen, initial]);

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
