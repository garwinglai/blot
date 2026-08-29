"use client";

import { useState } from "react";
import { PauseIcon, PlayIcon } from "@heroicons/react/24/outline";
import PlanFieldModal from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/PlanFieldModal";
import { revalidateAfterAction } from "@/components/features/chat/CampaignActionApprovalCard/revalidateAfterAction";
import Tooltip from "@/components/ui/Tooltip";

const NOUN = { campaign: "campaign", adset: "ad set", ad: "ad" };

/**
 * What a Status row can offer, from the two statuses Meta reports.
 *
 * ⚠️ IT READS `configuredStatus`, NOT `effectiveStatus`, AND THE DIFFERENCE IS THE WHOLE
 * POINT. Meta's effective status folds in the parents: an ad set nobody touched reads
 * CAMPAIGN_PAUSED when its campaign is off. Driving the button off that would offer
 * "Resume" on an ad set already switched on — the click succeeds on Meta, changes nothing
 * anyone can see, and reads as a broken product. The configured status is this entity's OWN
 * switch, which is the only thing this button owns. When the two disagree there is no
 * button, just a line naming the parent, because the fix is one level up.
 *
 * Exported for its own test: `held` is easy to miss by hand and was true of every ad set and
 * ad on the dogfood account the day this was written.
 *
 * @returns {{kind: "held"|"pause"|"resume"|"none", parent?: "campaign"|"adset"}}
 */
export function statusAction(entity) {
  const configured = String(entity?.configuredStatus || "").toUpperCase();
  const effective = String(entity?.effectiveStatus || entity?.status || "").toUpperCase();
  // This entity is switched ON and still not running, so a parent is holding it down and
  // its own switch is not the thing to touch.
  if (configured === "ACTIVE" && effective === "CAMPAIGN_PAUSED") return { kind: "held", parent: "campaign" };
  if (configured === "ACTIVE" && effective === "ADSET_PAUSED") return { kind: "held", parent: "adset" };
  if (configured === "ACTIVE") return { kind: "pause" };
  if (configured === "PAUSED") return { kind: "resume" };
  // In review, disapproved, archived, deleted — nothing this button can do.
  return { kind: "none" };
}

export default function SetupStatusControl({ entityType, entityId, entity, onSaved }) {
  const [open, setOpen] = useState(false);
  const action = statusAction(entity);

  if (action.kind === "held") {
    const isCampaign = action.parent === "campaign";
    return (
      <Tooltip label={`Resume the ${isCampaign ? "campaign" : "ad set"} to start this again`}>
        <span className="text-[11px] text-slate whitespace-nowrap">
          {isCampaign ? "Campaign is paused" : "Ad set is paused"}
        </span>
      </Tooltip>
    );
  }
  if (action.kind === "none") return null;

  const pausing = action.kind === "pause";
  const noun = NOUN[entityType] || "item";

  async function save() {
    const res = await fetch("/api/campaign-actions/execute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action_type: pausing ? "pause" : "resume",
        entity_type: entityType,
        entity_id: entityId,
      }),
    });
    const data = await res.json();
    if (!res.ok || data.success === false) throw new Error(data.error || "Meta rejected the change.");
    revalidateAfterAction({ campaignId: data?.campaign_id, entityId });
    setOpen(false);
    onSaved?.();
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] text-slate transition-colors hover:bg-plum/5 hover:text-plum"
      >
        {pausing ? <PauseIcon className="w-3.5 h-3.5" /> : <PlayIcon className="w-3.5 h-3.5" />}
        {pausing ? "Pause" : "Resume"}
      </button>

      <PlanFieldModal
        isOpen={open}
        onClose={() => setOpen(false)}
        title={pausing ? `Pause this ${noun}?` : `Resume this ${noun}?`}
        onSave={save}
        saveLabel={pausing ? "Pause on Meta" : "Resume on Meta"}
      >
        <p className="text-[13px] leading-relaxed text-ink">
          {pausing
            ? `It stops delivering right away. Nothing is deleted — its data stays and you can resume it whenever.`
            : `It starts delivering again${entityType === "ad" ? " once Meta finishes reviewing it" : ""}.`}
        </p>
        {pausing && entityType !== "ad" && (
          <p className="text-[12px] leading-relaxed text-slate">
            {/* Meta's own rule, and the reason "just pause it for a bit" is not free. */}
            Paused for more than 7 days, Meta restarts the learning phase when you resume, so
            delivery is rougher for a few days while it re-optimises.
          </p>
        )}
      </PlanFieldModal>
    </>
  );
}
