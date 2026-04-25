"use client";

import { isV4Plan } from "@/hooks/plan";
import PlanBriefV4 from "./v4/PlanBriefV4";
import PlanBriefLegacy from "./PlanBriefLegacy";

// Router. Branches on plan_version === "4.0":
//   - v4 plans get the Phase 5 redesigned brief (./v4/PlanBriefV4)
//   - everything else falls through to the legacy layout (./PlanBriefLegacy)
//
// Phase 8 cleanup deletes the legacy branch + ./PlanBriefLegacy.jsx +
// the unused legacy sub-components alongside it.
export default function PlanBriefView({ plan, assets, onApprove, onPush, onUpdate }) {
  if (!plan) return null;
  if (isV4Plan(plan.plan_data)) {
    return <PlanBriefV4 plan={plan} onApprove={onApprove} onPush={onPush} onUpdate={onUpdate} />;
  }
  return (
    <PlanBriefLegacy
      plan={plan}
      assets={assets}
      onApprove={onApprove}
      onPush={onPush}
      onUpdate={onUpdate}
    />
  );
}
