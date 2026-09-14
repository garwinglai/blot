"use client";

import { DocumentTextIcon } from "@heroicons/react/24/outline";
import ComposerPill from "@/components/features/chat/ComposerPill";

/**
 * Glass-panel "View Draft" pill shown on the chat input's image row once a
 * campaign exists in this conversation. A rotating-conic GlowEffect border
 * blinks until it is opened, then settles to a hover-only reveal.
 *
 * It says "Draft", not "Plan", because it opens the editable campaign in the
 * Campaigns panel, and Draft is what the rest of the app calls it.
 */
export default function ViewPlanPill({ onClick, viewed = false }) {
  return (
    <ComposerPill
      icon={DocumentTextIcon}
      label="View Draft"
      ariaLabel="View campaign draft"
      onClick={onClick}
      viewed={viewed}
    />
  );
}
