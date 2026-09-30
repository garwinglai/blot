"use client";

import { useState } from "react";
import { PauseIcon, PlayIcon } from "@heroicons/react/24/outline";
import PlanFieldModal from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/PlanFieldModal";
import { revalidateAfterAction } from "@/components/features/chat/CampaignActionApprovalCard/revalidateAfterAction";
import Tooltip from "@/components/ui/Tooltip";
import { Button } from "@/components/ui/Button";

const NOUN = { campaign: "campaign", adset: "ad set", ad: "ad" };

/**
 * What a Status row can offer, from the two statuses Meta reports.
 *
 * ⚠️ It reads `configuredStatus`, not `effectiveStatus`. Effective status folds in the parents,
 * so an ad set that is switched on reads CAMPAIGN_PAUSED when its campaign is off. A button
 * driven by that would offer a Resume that changes nothing. When the two disagree there is no
 * button, just a line naming the parent.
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
      {/* ⚠️ RESUME IS THE LOUD ONE. A paused campaign, ad set or ad spends nothing and
          learns nothing, so turning it back on is the action the page exists to offer, in
          plum. Pause stays quiet: it is a brake, and it should not read as the next step. */}
      <Button
        variant={pausing ? "secondary" : "primary"}
        size="sm"
        icon={pausing ? PauseIcon : PlayIcon}
        onClick={() => setOpen(true)}
      >
        {pausing ? `Pause ${noun}` : `Resume ${noun}`}
      </Button>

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
