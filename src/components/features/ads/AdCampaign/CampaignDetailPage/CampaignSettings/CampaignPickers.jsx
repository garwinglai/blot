"use client";

import ScheduleEditor from "../PlanBriefView/v5/PlanContext/editors/ScheduleEditor";
import IdentityEditor from "../PlanBriefView/v5/PlanContext/editors/IdentityEditor";
import { buildIdentityUpdate } from "@/lib/ads/plan/planEditTransforms";

/**
 * The campaign settings whose editor is a screen rather than a value: a date
 * range and a Page list.
 *
 * Everything else on the page edits in place. These keep the modals they always
 * had, opened from their field.
 */
export default function CampaignPickers({ picker, onClose, planData, schedule, updatePlan }) {
  return (
    <>
      <ScheduleEditor
        isOpen={picker === "schedule"}
        onClose={onClose}
        schedule={schedule}
        onSave={updatePlan}
      />
      <IdentityEditor
        isOpen={picker === "identity"}
        onClose={onClose}
        planData={planData}
        onSave={(sel) => updatePlan(buildIdentityUpdate(planData, sel))}
      />
    </>
  );
}
