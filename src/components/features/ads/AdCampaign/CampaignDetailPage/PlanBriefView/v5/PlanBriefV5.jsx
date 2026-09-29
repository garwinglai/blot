"use client";

import { useCohortDraft } from "@/hooks/cohort/useCohortDraft";
import { getPhaseState, PHASE_STATUSES } from "@/lib/ai/agents/blot/creativePhase/phaseState";
import { usePlanUpdate } from "@/hooks/plan/usePlanUpdate";
import CampaignSettings from "../../CampaignSettings";
import { EditableName } from "../../SettingsKit";
import PlanNumbers from "./PlanNumbers";

/**
 * The Campaign step: its settings, in Ads Manager's own shape.
 *
 * This component owns one thing — the write. Every field on the page saves
 * through updatePlan (see usePlanUpdate), which paints the edit immediately and
 * writes the SWR cache the plan was loaded under, so sibling surfaces re-derive
 * from one place rather than from a refetch race.
 */
export default function PlanBriefV5({ plan, vm, v5, cacheCampaignId, onRenameCampaign = null }) {
  // Lock editing while the creative batch is generating (a half-built plan
  // shouldn't shift under the user), and once pushed to Meta (read-only record).
  const { draft: cohortDraft } = useCohortDraft(plan?.id);
  const generating = getPhaseState(cohortDraft?.locked_state).status === PHASE_STATUSES.GENERATING;
  const isEditable = plan?.status !== "pushed" && !generating;
  // Every field saves through this: applied locally first so the control moves
  // under the cursor, then reconciled with the server's answer.
  const updatePlan = usePlanUpdate({ plan, campaignId: cacheCampaignId });


  if (!vm || !v5) return null;

  return (
    <div className="min-w-0">
      <div className="mb-5">
        <h2 className="text-[15px] font-semibold text-ink">Campaign</h2>
        {/* ⚠️ RENAMED THROUGH THE CALLER'S WRITE, WHICH MOVES BOTH NAMES. The
            campaign is a row in the campaigns table AND a campaign_name on the
            plan; writing only the plan here would leave the panel header and the
            Campaigns list showing the old one. A campaign has no automatic name
            to fall back to, so a blank one is refused rather than cleared. */}
        <div className="mt-0.5 text-[12.5px] text-slate">
          <EditableName
            value={plan?.plan_data?.campaign_name || ""}
            display={plan?.plan_data?.campaign_name || "Not named yet"}
            disabled={!isEditable || !onRenameCampaign}
            title="Click to rename this campaign"
            onSave={(name) => onRenameCampaign(name)}
          />
        </div>
        <PlanNumbers planData={plan?.plan_data} />
      </div>
      <CampaignSettings plan={plan} vm={vm} v5={v5} isEditable={isEditable} updatePlan={updatePlan} />
    </div>
  );
}
