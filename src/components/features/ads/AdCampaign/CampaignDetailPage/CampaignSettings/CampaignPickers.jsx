"use client";

import ScheduleEditor from "../PlanBriefView/v5/PlanContext/editors/ScheduleEditor";

/**
 * The campaign settings whose editor is a screen rather than a value: a date
 * range.
 *
 * Everything else on the page edits in place. This keeps the modal it always
 * had, opened from its field.
 */
export default function CampaignPickers({ picker, onClose, schedule, updatePlan }) {
  return (
    <ScheduleEditor
      isOpen={picker === "schedule"}
      onClose={onClose}
      schedule={schedule}
      onSave={updatePlan}
    />
  );
}
