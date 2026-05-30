"use client";

import { InformationCircleIcon } from "@heroicons/react/24/outline";
import HealthBadge from "../shared/HealthBadge";

const STATUS_STYLES = {
  active: { text: "text-emerald-600", dot: "bg-emerald-600" },
  paused: { text: "text-amber-600", dot: "bg-amber-600" },
  draft: { text: "text-slate", dot: "bg-slate" },
  deleted: { text: "text-red-500", dot: "bg-red-500" },
  archived: { text: "text-slate/50", dot: "bg-slate/50" },
};

const EFFECTIVE_STATUS_LABELS = {
  ACTIVE: "Delivering",
  PAUSED: "Paused",
  DELETED: "Deleted",
  ARCHIVED: "Archived",
  PENDING_REVIEW: "Pending review",
  DISAPPROVED: "Disapproved",
  PREAPPROVED: "Preapproved",
  PENDING_BILLING_INFO: "Billing issue",
  CAMPAIGN_PAUSED: "Campaign paused",
  ADSET_PAUSED: "Ad set paused",
  IN_PROCESS: "Processing",
  WITH_ISSUES: "Has issues",
};

function getDeliveryReason(effectiveStatus, hasIssues, issuesInfo) {
  if (hasIssues && issuesInfo?.length > 0) {
    const issue = issuesInfo[0];
    return issue.error_summary || issue.error_message || "Campaign has delivery issues";
  }
  if (effectiveStatus && effectiveStatus !== "ACTIVE") {
    return EFFECTIVE_STATUS_LABELS[effectiveStatus] || effectiveStatus;
  }
  return null;
}

export default function CampaignCardHeader({ name, status, effectiveStatus, hasIssues, issuesInfo, accountStatus, healthStatus }) {
  const styles = STATUS_STYLES[status?.toLowerCase()] || STATUS_STYLES.draft;
  const hasAccountIssue = accountStatus && !accountStatus.canDeliver;
  const isDelivering = effectiveStatus === "ACTIVE" && !hasIssues && !hasAccountIssue;
  const deliveryReason =
    hasAccountIssue && status?.toLowerCase() === "active"
      ? accountStatus.deliveryIssue
      : getDeliveryReason(effectiveStatus, hasIssues, issuesInfo);

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <h3 className="text-base font-medium text-ink mb-1.5 line-clamp-2">{name}</h3>
      <div className="flex-1 min-h-0" aria-hidden />
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
        <span className={`flex items-center gap-1.5 font-medium ${styles.text}`}>
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${styles.dot}`} />
          {status}
        </span>
        <span className="text-slate/40" aria-hidden>·</span>
        {isDelivering ? (
          <span className="text-emerald-600">Delivering</span>
        ) : (
          <span className="text-slate group/delivery relative inline-flex items-center gap-1">
            Not Delivering
            {deliveryReason && (
              <>
                <InformationCircleIcon className="w-3.5 h-3.5 text-slate/60 shrink-0" />
                <div className="absolute left-0 top-full mt-1 z-10 hidden group-hover/delivery:block">
                  <div className="bg-coal text-white text-xs px-2 py-1 rounded shadow-lg whitespace-nowrap max-w-[200px]">
                    {deliveryReason}
                  </div>
                </div>
              </>
            )}
          </span>
        )}
        {healthStatus && (
          <>
            <span className="text-slate/40" aria-hidden>·</span>
            <HealthBadge compositeHealth={healthStatus} />
          </>
        )}
      </div>
    </div>
  );
}
