"use client";

import { PauseCircleIcon } from "@heroicons/react/24/solid";
import StatusDot from "../../CampaignsPage/StatusDot";
import HeaderProduct from "./HeaderProduct";
import HeaderChatLink from "./HeaderChatLink";
import HeaderGoLive from "./HeaderGoLive";
import { getDeliveryReason } from "./deliveryStatus";
import { InlineNameEditor } from "@/components/ui/InlineNameEditor";

// A paused campaign that has never gone live (no `wentLiveAt`) reads as "In Meta
// drafts"; one that ran and stopped reads as "Paused". The `campaign` object is
// Meta-derived (status "Paused"/"Active") for live campaigns and the DB row
// (lowercase status) in the Plan-panel brief, so handle both casings.
function statusKey(campaign, wentLiveAt) {
  if (campaign.status === "Active") return campaign.isSpending ? "live" : "idle";
  if (campaign.status === "Paused") return wentLiveAt ? "paused" : "in_meta_drafts";
  const s = (campaign.status || "").toLowerCase();
  if (s === "paused") return wentLiveAt ? "paused" : "in_meta_drafts";
  return s || "draft";
}

export default function CampaignHeader({ campaign, product, onLinkProduct, onRemoveProduct, wentLiveAt, onRename = null, canEditName = false, rightSlot = null, chatCampaignId = null, goLive = null }) {
  const key = statusKey(campaign, wentLiveAt);
  // Why isn't it delivering, from real signals (effective status + Meta issues)
  // rather than the lifetime-spend `isSpending` flag, which isn't wired on the
  // single-campaign fetch. Only surfaced when the user meant it to run (or Meta
  // flagged an issue) — a deliberately paused campaign needs no callout.
  const deliveryReason = getDeliveryReason(campaign.effectiveStatus, campaign.hasIssues, campaign.issuesInfo);
  const showNotSpending = !!deliveryReason && (campaign.configuredStatus === "ACTIVE" || campaign.hasIssues);

  return (
    <header className="mb-3 min-w-0 flex flex-col items-start gap-2 @min-[420px]:flex-row @min-[420px]:items-center @min-[420px]:justify-between @min-[420px]:gap-4">
      <div className="min-w-0 max-w-full @min-[420px]:flex-1">
        <h1 className="text-lg font-medium text-ink min-w-0 flex w-full">
          {canEditName && onRename ? (
            <InlineNameEditor
              value={campaign.name}
              onCommit={onRename}
              ariaLabel="Rename campaign"
              inputClassName="text-lg font-medium text-ink w-full"
            />
          ) : (
            <span className="truncate">{campaign.name}</span>
          )}
        </h1>
        <div className="mt-1 flex items-center flex-wrap gap-x-2.5 gap-y-1 text-xs text-slate">
          <StatusDot status={key} />
          {showNotSpending && (
            <>
              <span className="text-slate/30" aria-hidden>·</span>
              <span className="inline-flex items-center gap-1.5 text-slate">
                <PauseCircleIcon className="w-3.5 h-3.5 text-slate/60" />
                {deliveryReason}
              </span>
            </>
          )}
        </div>
      </div>
      {/* Right cluster, one row: "Open linked chat", then the product this
          campaign sells on the far right. Both children hide themselves when
          they have nothing to show, so the row collapses cleanly. It wraps
          rather than squeezes when the panel is narrow. */}
      <div className="shrink-0 flex flex-wrap items-center justify-end gap-2">
        <HeaderChatLink campaignId={chatCampaignId} />
        {onLinkProduct && <HeaderProduct product={product} onLinkProduct={onLinkProduct} onRemoveProduct={onRemoveProduct} />}
        {/* ⚠️ KEYED ON THE STATUS, NOT ON `wentLiveAt`. Only "pushed and never
            started" and "ran and stopped" get a button; a plan that was never
            pushed has nothing on Meta to start. HeaderGoLive owns which word
            goes on it. */}
        <HeaderGoLive
          statusKey={key}
          status={goLive?.status}
          error={goLive?.error}
          onGoLive={goLive?.onGoLive}
        />
      </div>
      {rightSlot}
    </header>
  );
}
