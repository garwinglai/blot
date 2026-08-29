"use client";

import { DocumentTextIcon } from "@heroicons/react/24/outline";
import ComposerPill from "@/components/features/chat/ComposerPill";

/**
 * Glass-panel "View Draft" pill shown on the chat input's image row once a
 * campaign exists in this conversation. A rotating-conic GlowEffect border
 * blinks until it is opened, then settles to a hover-only reveal.
 *
 * ⚠️ IT SAYS DRAFT, NOT PLAN. "Plan" was the name of a panel that no longer
 * exists, and it described a document — a thing to read. What this opens is the
 * campaign itself, editable and one button from launching, sitting in the
 * Campaigns panel next to everything already on Meta. Draft is what the rest of
 * the app calls it, so this calls it that too.
 *
 * The chrome moved to ComposerPill when the landing-page analysis got a pill of
 * its own — two pills on one row that looked the same by coincidence would drift.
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
