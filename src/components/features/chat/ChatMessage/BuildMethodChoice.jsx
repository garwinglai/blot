"use client";

import { METHOD_LABELS } from "@/components/features/ads/CampaignCreate/campaignMethods";
import ActionTab from "./ActionTab";

/**
 * "Who builds this campaign?" — the same fork as the "+ Campaign" modal, asked
 * in chat when the owner asks Blot for a campaign there instead.
 *
 * Surfaced deterministically by the route (runBuildMethodChoiceTrigger), not by
 * a tool call: a prompt guard asking the model to check first is the kind of
 * instruction it drops the moment campaign context competes for its attention.
 *
 * Two full-width rows in the same style as every other tap-to-choose tab in chat. They
 * carry equal weight on purpose: building it yourself is not the lesser path, and a
 * filled-vs-outlined pair would say it is. The framing lives in Blot's prose above, so
 * the card renders only the actions.
 */
export default function BuildMethodChoice({ onBlotBuilds, onOwnerBuilds, disabled = false }) {
  return (
    <div className="mt-3">
      <ActionTab label={METHOD_LABELS.blot} onClick={onBlotBuilds} stale={disabled} />
      <ActionTab label={METHOD_LABELS.manual} onClick={onOwnerBuilds} stale={disabled} />
    </div>
  );
}
