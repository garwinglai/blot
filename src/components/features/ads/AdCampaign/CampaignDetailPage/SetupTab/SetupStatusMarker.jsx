"use client";

import { CheckIcon, ExclamationCircleIcon, PauseIcon } from "@heroicons/react/24/solid";
import Tooltip from "@/components/ui/Tooltip";

/**
 * What a node in the Setup tree is DOING, in one glyph — the live twin of the builder's
 * NodeMarker.
 *
 * ⚠️ THE DRAFT TREE MARKS COMPLETENESS; THIS ONE MARKS DELIVERY, AND THEY ARE NOT THE SAME
 * QUESTION. A draft node is missing a field or it is not. A live node has already been
 * created on Meta — every field is filled by definition — so a completeness tick would say
 * "ready" on all of them and carry no information. What an owner actually wants to see down
 * the tree of a running campaign is which parts are spending and which are not, and Meta's
 * effective status answers exactly that, including the case a status alone hides: an ad set
 * that reads PAUSED because its CAMPAIGN is paused, not because anyone paused it.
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
      <Tooltip label={`${label} — Meta is reviewing this, it starts delivering once that clears`}>
        <span className="shrink-0 w-4 h-4 rounded-full border-2 border-slate/25 border-t-plum animate-spin" role="img" aria-label={label} />
      </Tooltip>
    );
  }

  if (s === "ACTIVE") {
    return (
      <Tooltip label="Active — delivering now">
        <span className="shrink-0 w-4 h-4 rounded-full bg-sage flex items-center justify-center" role="img" aria-label="Active">
          <CheckIcon className="w-2.5 h-2.5 text-white" strokeWidth={3} />
        </span>
      </Tooltip>
    );
  }

  if (s === "DISAPPROVED" || s === "WITH_ISSUES") {
    return (
      <Tooltip label={`${label} — this is not delivering and needs attention`}>
        <span className="shrink-0 inline-flex" role="img" aria-label={label}>
          <ExclamationCircleIcon className="w-4 h-4 text-apricot-deep" />
        </span>
      </Tooltip>
    );
  }

  if (BAD.has(s)) {
    return (
      <Tooltip label={`${label} — not delivering`}>
        <span className="shrink-0 w-4 h-4 rounded-full bg-slate/20 flex items-center justify-center" role="img" aria-label={label}>
          <PauseIcon className="w-2.5 h-2.5 text-slate" />
        </span>
      </Tooltip>
    );
  }

  return <span className="shrink-0 w-4 h-4 rounded-full border border-slate/25" aria-hidden="true" />;
}
