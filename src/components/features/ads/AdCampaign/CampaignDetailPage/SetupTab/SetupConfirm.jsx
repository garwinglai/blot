"use client";

import { useState } from "react";
import PlanFieldModal from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/PlanFieldModal";
import RelearnWarning from "./RelearnWarning";

/**
 * The step between picking a value and it being true on Meta.
 *
 * ⚠️ IT EXISTS FOR THE CONTROLS THAT SAVE ON A SINGLE CLICK, AND ONLY THOSE. Most settings
 * here are edited in a drawer whose own Save button is already the moment of approval, and
 * wrapping those would make every change a two-step. A switch and a picker are not: on a
 * draft, flipping Advantage+ off writes to a plan and costs nothing until launch, and the
 * identical control on a live ad set changes who sees the ads and restarts Meta's learning.
 * Human-in-the-loop (see PRODUCTION-GRADE) names targeting and budget explicitly.
 *
 * ⚠️ IT SAYS WHAT THE CHANGE COSTS AND THEN LETS IT HAPPEN. The learning restart is real and
 * sometimes exactly the intent. Per feedback_no_hard_blocks it is stated, never blocked. A
 * change that restarts learning lists every effect (RelearnWarning): a one-line "delivery is
 * rougher for a few days" undersold a reset that can take weeks to settle.
 */
export function useSetupConfirm() {
  const [pending, setPending] = useState(null);

  /**
   * @param {object} ask
   * @param {string} ask.title     what is about to change, as a question
   * @param {string} ask.summary   the change in the owner's words, from → to
   * @param {boolean|Object} ask.relearns whether it restarts learning. An object names what:
   *   { scope: "ad"|"adset"|"campaign", campaignId, adSetId, adSetName, adCount } (RelearnWarning)
   * @param {Function} ask.run     the write, which may throw the message to show
   * @param {Function} [ask.onCancel] called when the owner closes without saving, so a
   *   field that already shows the new value can put the old one back
   */
  const confirm = (ask) => setPending(ask);

  const modal = (
    <PlanFieldModal
      isOpen={!!pending}
      onClose={() => { pending?.onCancel?.(); setPending(null); }}
      title={pending?.title || ""}
      onSave={async () => { await pending.run(); setPending(null); }}
      saveLabel={pending?.relearns ? "Continue" : "Save to Meta"}
    >
      {pending?.summary && <p className="text-[13px] leading-relaxed text-ink">{pending.summary}</p>}
      {pending?.relearns && (
        <RelearnWarning {...(typeof pending.relearns === "object" ? pending.relearns : {})} />
      )}
      <p className="text-[12px] leading-relaxed text-slate">
        This changes your live campaign on Meta right away.
      </p>
    </PlanFieldModal>
  );

  return { confirm, modal };
}
