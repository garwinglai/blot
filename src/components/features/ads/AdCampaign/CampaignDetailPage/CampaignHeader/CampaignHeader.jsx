"use client";

import { PauseCircleIcon } from "@heroicons/react/24/solid";
import StatusDot from "../../CampaignsPage/StatusDot";
import HeaderProduct from "./HeaderProduct";
import HeaderChatLink from "./HeaderChatLink";
import { CampaignStatusActions, controlKeyFor } from "../CampaignStatus";
import { getDeliveryReason } from "./deliveryStatus";
import ReviewChip from "./ReviewChip";
import { InlineNameEditor } from "@/components/ui/InlineNameEditor";

// A paused campaign that has never gone live (no `wentLiveAt`) reads as "In Meta
// drafts"; one that ran and stopped reads as "Paused". The `campaign` object is
// Meta-derived (status "Paused"/"Active") for live campaigns and the DB row
// (lowercase status) in the Plan-panel brief, so handle both casings.
//
// ⚠️ DISPLAY ONLY. This is delivery — what Meta is doing right now — and it is
// what the dot shows. The start/stop button must NOT read it: a campaign in
// Meta's review queue lands here as "draft", which offers no action, so keying
// the button on this took the stop control away for the whole review window.
// The button reads controlKeyFor, which is the switch the owner set.
function statusKey(campaign, wentLiveAt) {
  if (campaign.status === "Active") return campaign.isSpending ? "live" : "idle";
  if (campaign.status === "Paused") return wentLiveAt ? "paused" : "in_meta_drafts";
  const s = (campaign.status || "").toLowerCase();
  if (s === "paused") return wentLiveAt ? "paused" : "in_meta_drafts";
  return s || "draft";
}

export default function CampaignHeader({ campaign, product, onLinkProduct, onRemoveProduct, wentLiveAt, onRename = null, canEditName = false, rightSlot = null, chatCampaignId = null, goLive = null, adReview = null }) {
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
        {/* The status reads as a pill, not as a caption. Whether a campaign is
            spending right now is the first thing this page has to answer, and
            it was answering it in the same 12px grey as everything else. */}
        <div className="mt-2 flex items-center flex-wrap gap-x-2.5 gap-y-1.5 text-xs text-slate">
          <StatusDot status={key} variant="pill" />
          {/* Beside the status, never instead of it. Review is an ad-level fact:
              a campaign mid-review is still live and still spending on whichever
              ads already cleared. */}
          <ReviewChip summary={adReview} />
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
        {/* ⚠️ KEYED ON controlKeyFor, NOT ON `key`. `key` is the delivery status
            that drives the dot, and a campaign in Meta's review queue reads
            "draft" there — which would take the stop button away for the whole
            review window. The switch reads what the owner SET. A plan that was
            never pushed still has nothing on Meta to start or stop, so it
            correctly gets nothing. */}
        <CampaignStatusActions
          statusKey={controlKeyFor(campaign, wentLiveAt)}
          status={goLive?.status}
          error={goLive?.error}
          onAction={goLive?.onAction}
        />
      </div>
      {rightSlot}
    </header>
  );
}
