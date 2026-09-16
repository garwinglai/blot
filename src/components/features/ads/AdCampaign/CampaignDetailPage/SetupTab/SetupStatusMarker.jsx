"use client";

import { CheckIcon, ExclamationCircleIcon, PauseIcon } from "@heroicons/react/16/solid";
import Tooltip from "@/components/ui/Tooltip";
import { MARKER_SLOT } from "../DraftBuilder/NodeMarker";

/**
 * What a node in the Setup tree is DOING, in one glyph — the live twin of the builder's
 * NodeMarker, drawn the same size in the same 16px slot so the two trees match.
 *
 * The draft tree marks completeness. This one marks delivery, since every live node is
 * complete by definition. Meta's effective status also catches an ad set held by a paused
 * campaign.
 */
const REVIEW = new Set(["PENDING_REVIEW", "IN_PROCESS", "PENDING_BILLING_INFO"]);
const BAD = new Set(["DISAPPROVED", "WITH_ISSUES", "ADSET_PAUSED", "CAMPAIGN_PAUSED", "PAUSED", "ARCHIVED", "DELETED"]);

/** Meta's status, said the way a person would say it. */
export function statusLabel(raw) {
  if (!raw) return "Unknown";
  return String(raw)
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/(^|\s)\w/g, (m) => m.toUpperCase());
}

export default function SetupStatusMarker({ status }) {
  const s = String(status || "").toUpperCase();
  const label = statusLabel(status);

  if (REVIEW.has(s)) {
    return (
      <Tooltip label={`${label}. Meta is reviewing this, and it starts delivering once that clears.`}>
        <span className={MARKER_SLOT} role="img" aria-label={label}>
          <span className="h-3 w-3 rounded-full border-[1.5px] border-slate/25 border-t-plum animate-spin" />
        </span>
      </Tooltip>
    );
  }

  if (s === "ACTIVE") {
    return (
      <Tooltip label="Active, delivering now">
        <span className={MARKER_SLOT} role="img" aria-label="Active">
          <CheckIcon className="h-3.5 w-3.5 text-sage-deep" />
        </span>
      </Tooltip>
    );
  }

  if (s === "DISAPPROVED" || s === "WITH_ISSUES") {
    return (
      <Tooltip label={`${label}. Not delivering, and it needs attention.`}>
        <span className={MARKER_SLOT} role="img" aria-label={label}>
          <ExclamationCircleIcon className="h-3.5 w-3.5 text-apricot-deep" />
        </span>
      </Tooltip>
    );
  }

  if (BAD.has(s)) {
    return (
      <Tooltip label={`${label}. Not delivering.`}>
        <span className={MARKER_SLOT} role="img" aria-label={label}>
          <PauseIcon className="h-3.5 w-3.5 text-slate" />
        </span>
      </Tooltip>
    );
  }

  return (
    <span className={MARKER_SLOT} aria-hidden="true">
      <span className="h-2.5 w-2.5 rounded-full border border-slate/40" />
    </span>
  );
}
