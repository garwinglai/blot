"use client";

import Link from "next/link";
import { ArrowLeftIcon, InformationCircleIcon } from "@heroicons/react/24/outline";
import { getDeliveryReason } from "./deliveryStatus";
import HealthBadge from "../../shared/HealthBadge";

const STATUS_STYLES = {
  active: { text: "text-emerald-600", dot: "bg-emerald-600" },
  paused: { text: "text-amber-600", dot: "bg-amber-600" },
  draft: { text: "text-slate", dot: "bg-slate" },
  deleted: { text: "text-red-500", dot: "bg-red-500" },
  archived: { text: "text-slate/50", dot: "bg-slate/50" },
};

export default function CampaignHeader({ campaign, accountStatus, healthStatus }) {
  const styles = STATUS_STYLES[campaign.status.toLowerCase()] || STATUS_STYLES.draft;
  const hasAccountIssue = accountStatus && !accountStatus.canDeliver;
  const isDelivering =
    campaign.effectiveStatus === "ACTIVE" && !campaign.hasIssues && !hasAccountIssue;
  const deliveryReason =
    hasAccountIssue && campaign.status.toLowerCase() === "active"
      ? accountStatus.deliveryIssue
      : getDeliveryReason(campaign.effectiveStatus, campaign.hasIssues, campaign.issuesInfo);

  return (
    <header className="mb-6">
      <Link
        href="/ads/campaign"
        className="inline-flex items-center gap-2 text-sm text-slate hover:text-ink transition-colors mb-6"
      >
        <ArrowLeftIcon className="w-4 h-4" />
        Back to campaigns
      </Link>

      <div>
        <h1 className="text-3xl font-semibold text-ink">{campaign.name}</h1>
        <div className="flex items-center justify-between gap-4 mt-1">
          <div className="flex items-center gap-3 shrink-0">
            <span className={`flex items-center gap-1.5 text-sm font-light ${styles.text}`}>
              <span className={`w-2 h-2 rounded-full ${styles.dot}`} />
              {campaign.status}
            </span>
            <span className="text-slate/30">|</span>
            {isDelivering ? (
              <span className="text-sm text-emerald-600">Delivering</span>
            ) : (
              <DeliveryStatusWithTooltip deliveryReason={deliveryReason} />
            )}
            {healthStatus && (
              <>
                <span className="text-slate/30">|</span>
                <HealthBadge compositeHealth={healthStatus} />
              </>
            )}
          </div>
          <p className="text-slate">{campaign.objective}</p>
        </div>
      </div>
    </header>
  );
}

function DeliveryStatusWithTooltip({ deliveryReason }) {
  return (
    <div className="flex items-center gap-1 group relative">
      <span className="text-sm text-slate">Not Delivering</span>
      {deliveryReason && (
        <>
          <InformationCircleIcon className="w-4 h-4 text-slate/60" />
          <div className="absolute left-0 top-full mt-1 z-10 hidden group-hover:block">
            <div className="bg-ink text-white text-xs px-2 py-1 rounded shadow-lg whitespace-nowrap max-w-[240px]">
              {deliveryReason}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
