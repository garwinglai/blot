"use client";

import { METHOD_LABELS } from "@/components/features/ads/CampaignCreate/campaignMethods";

/**
 * "Who builds this campaign?" — the same fork as the "+ Campaign" modal, asked
 * in chat when the owner asks Blot for a campaign there instead.
 *
 * Surfaced deterministically by the route (runBuildMethodChoiceTrigger), not by
 * a tool call: a prompt guard asking the model to check first is exactly the
 * kind of instruction it drops the moment campaign context competes (see
 * NewCampaignChoice for the same lesson, learned the expensive way).
 *
 * The two buttons carry equal weight on purpose. Building it yourself is not
 * the lesser path, and a filled-vs-outlined pair would say it is. The framing
 * lives in Blot's prose above, so the card renders only the actions.
 */
export default function BuildMethodChoice({ onBlotBuilds, onOwnerBuilds, disabled = false }) {
  const cls =
    "px-3.5 py-1.5 text-[13px] font-medium text-plum border border-plum/30 bg-plum/5 rounded-md hover:bg-plum/10 transition-colors disabled:opacity-50";
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <button type="button" onClick={onBlotBuilds} disabled={disabled} className={cls}>
        {METHOD_LABELS.blot}
      </button>
      <button type="button" onClick={onOwnerBuilds} disabled={disabled} className={cls}>
        {METHOD_LABELS.manual}
      </button>
    </div>
  );
}
