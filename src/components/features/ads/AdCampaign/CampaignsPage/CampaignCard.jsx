"use client";

import Link from "next/link";
import { InformationCircleIcon } from "@heroicons/react/24/outline";

// Status styling for the main status badge
const STATUS_STYLES = {
  active: { text: "text-emerald-600", dot: "bg-emerald-600" },
  paused: { text: "text-amber-600", dot: "bg-amber-600" },
  draft: { text: "text-slate", dot: "bg-slate" },
  deleted: { text: "text-red-500", dot: "bg-red-500" },
  archived: { text: "text-slate/50", dot: "bg-slate/50" },
};

// Friendly labels for effective_status values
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

export default function CampaignCard({ campaign, accountStatus }) {
  const { id, name, objective, status, effectiveStatus, hasIssues, issuesInfo, insights } = campaign;
  const styles = STATUS_STYLES[status.toLowerCase()] || STATUS_STYLES.draft;

  // Determine delivery status - check account-level issues first
  const hasAccountIssue = accountStatus && !accountStatus.canDeliver;
  const isDelivering = effectiveStatus === "ACTIVE" && !hasIssues && !hasAccountIssue;
  const deliveryReason = hasAccountIssue && status.toLowerCase() === "active"
    ? accountStatus.deliveryIssue
    : getDeliveryReason(effectiveStatus, hasIssues, issuesInfo);

  return (
    <Link
      href={`/ads/campaign/${id}`}
      className="flex flex-col h-full p-4 rounded-xl border border-slate/20 hover:border-plum/30 hover:bg-plum/5 transition-colors"
    >
      {/* Status badge */}
      <div className="mb-1">
        <span className={`flex items-center gap-1.5 text-xs font-light ${styles.text}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${styles.dot}`} />
          {status}
        </span>
      </div>

      {/* Delivery status row */}
      <div className="flex items-center gap-1 mb-3">
        {isDelivering ? (
          <span className="text-xs text-emerald-600">Delivering</span>
        ) : (
          <div className="flex items-center gap-1 group relative">
            <span className="text-xs text-slate">Not Delivering</span>
            {deliveryReason && (
              <>
                <InformationCircleIcon className="w-3.5 h-3.5 text-slate/60" />
                {/* Tooltip */}
                <div className="absolute left-0 top-full mt-1 z-10 hidden group-hover:block">
                  <div className="bg-ink text-white text-xs px-2 py-1 rounded shadow-lg whitespace-nowrap max-w-[200px]">
                    {deliveryReason}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Campaign name and objective - flex-grow to push metrics to bottom */}
      <div className="flex-grow">
        <h3 className="text-base font-medium text-ink mb-1 line-clamp-2 overflow-hidden">{name}</h3>
        <p className="text-sm text-slate">{objective}</p>
      </div>

      {/* Metrics grid - 5 metrics in 2 rows */}
      <div className="mt-4 pt-4 border-t border-slate/10 relative">
        <div className="grid grid-cols-3 gap-3">
          <MetricItem label="Spend" value={formatCurrency(insights?.spend)} />
          <MetricItem label="Results" value={formatNumber(insights?.conversions)} />
          <MetricItem label="Cost/Result" value={formatCurrency(insights?.costPerResult)} />
        </div>
        <div className="grid grid-cols-2 gap-3 mt-3">
          <MetricItem label="Impressions" value={formatNumber(insights?.impressions)} />
          <MetricItem label="Clicks" value={formatNumber(insights?.clicks)} />
        </div>
        
        {/* Metrics explanation tooltip */}
        <div className="absolute bottom-0 right-0 group">
          <InformationCircleIcon className="w-4 h-4 text-slate/40 hover:text-slate/60" />
          <div className="absolute bottom-full right-0 mb-2 z-20 hidden group-hover:block">
            <div className="bg-ink text-white text-xs p-3 rounded-lg shadow-lg w-56">
              <p className="font-medium mb-2">Metrics Guide</p>
              <ul className="space-y-1.5">
                <li><span className="text-white/70">Spend:</span> Total amount spent</li>
                <li><span className="text-white/70">Results:</span> Total conversions/actions</li>
                <li><span className="text-white/70">Cost/Result:</span> Avg. cost per conversion</li>
                <li><span className="text-white/70">Impressions:</span> Times ad was shown</li>
                <li><span className="text-white/70">Clicks:</span> Total link clicks</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </Link>
  );
}

function MetricItem({ label, value }) {
  return (
    <div>
      <p className="text-xs text-slate">{label}</p>
      <p className="text-sm font-medium text-ink">{value}</p>
    </div>
  );
}

/**
 * Get the reason why the campaign is not delivering
 */
function getDeliveryReason(effectiveStatus, hasIssues, issuesInfo) {
  // Check issues_info first - contains specific delivery problems
  if (hasIssues && issuesInfo?.length > 0) {
    const issue = issuesInfo[0];
    return issue.error_summary || issue.error_message || "Campaign has delivery issues";
  }

  // Fall back to effective_status
  if (effectiveStatus && effectiveStatus !== "ACTIVE") {
    return EFFECTIVE_STATUS_LABELS[effectiveStatus] || effectiveStatus;
  }

  return null;
}

function formatCurrency(cents) {
  if (!cents) return "$0.00";
  return `$${(cents / 100).toFixed(2)}`;
}

function formatNumber(num) {
  if (!num) return "0";
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return num.toString();
}
