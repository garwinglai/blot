"use client";

import { PauseCircleIcon } from "@heroicons/react/24/solid";
import StatusDot from "../../CampaignsPage/StatusDot";
import HeaderProduct from "./HeaderProduct";
import HeaderChatLink from "./HeaderChatLink";
import { CampaignStatusActions, controlKeyFor } from "../CampaignStatus";
import { getDeliveryReason, statusKey } from "./deliveryStatus";
import ReviewChip from "./ReviewChip";
import { META_STAGE_LABELS, META_STAGE_NOTES } from "./metaStage";
import { reviewChipLabel } from "@/lib/ads/adReviewStatus";
import { InlineNameEditor } from "@/components/ui/InlineNameEditor";

/**
 * One row for identity: the switch, the name, the status, and the product on the
 * far right.
 *
 * No spend or cost figures here. Those move with the date filter and belong
 * where that filter is visible. Status does not move with it.
 *
 * Kept separate from the tabs row, which already carries per-tab controls
 * (history dropdown, Reanalyze) and would wrap.
 *
 * Shared with the plan brief (CampaignDetailContent renders one header for
 * both), so the two surfaces cannot drift apart.
 */
export default function CampaignHeader({ campaign, product, onLinkProduct, wentLiveAt, onRename = null, canEditName = false, rightSlot = null, chatCampaignId = null, goLive = null, adReview = null, stage = null }) {
  const key = statusKey(campaign, wentLiveAt);
  // `stage` is Meta's own delivery word (metaStage.js), shown AFTER "Live on
  // Meta", never instead of it: Live/Paused answers "is this spending", the stage
  // matches Ads Manager. Only a live campaign has one.
  const liveStage = key === "live" ? stage : null;
  const stageNote = liveStage ? META_STAGE_NOTES[liveStage] : null;
  // Why it isn't delivering, from effective status and Meta issues. Only shown
  // when the user meant it to run or Meta flagged an issue. A deliberately
  // paused campaign needs no callout.
  const deliveryReason = getDeliveryReason(campaign.effectiveStatus, campaign.hasIssues, campaign.issuesInfo);
  const showNotSpending = !!deliveryReason && (campaign.configuredStatus === "ACTIVE" || campaign.hasIssues);
  // Checked here as well as inside ReviewChip so the line below renders only
  // when it has something to hold.
  const showReview = !!reviewChipLabel(adReview);

  return (
    <header className="mb-3 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex items-center gap-2.5 min-w-0">
          {/* The page's own switch, left of the name it acts on. No label, since
              the status beside the name already says whether it is running.

              ⚠️ Keyed on controlKeyFor, not `key`. `key` is delivery status, and
              a campaign in Meta's review queue reads "draft" there, which would
              remove the stop control during review. The switch reads what the
              owner set. A never-pushed plan gets no switch. */}
          <div className="shrink-0">
            <CampaignStatusActions
              statusKey={controlKeyFor(campaign, wentLiveAt)}
              status={goLive?.status}
              error={goLive?.error}
              onAction={goLive?.onAction}
              align="start"
            />
          </div>

          {/* min-w-0 is what lets a long campaign name truncate instead of
              forcing the row wider than the panel — the name gives way before
              the status does. The editable surface (the plan brief, pre-push)
              takes flex-1 because InlineNameEditor's input is w-full, which
              resolves to nearly nothing inside a flex item sized to its content.
              The live campaign page is never editable. */}
          <h1 className={`text-lg font-medium text-ink min-w-0 flex ${canEditName && onRename ? "flex-1" : ""}`}>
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

          {/* Sits next to the name rather than at the right edge.

              ⚠️ h-7 matches the h1's 28px line box so the status centres on the
              same line as the title. If the title's type scale changes, change
              this with it. */}
          <span className="shrink-0 flex h-7 items-center">
            <StatusDot status={key} variant="inline" detail={liveStage ? META_STAGE_LABELS[liveStage] : null} />
          </span>
        </div>

        {/* Right cluster: "Open linked chat", then the product this campaign
            sells. Both hide themselves when they have nothing to show, so the
            cluster collapses cleanly and the title takes the space back. */}
        <div className="shrink-0 flex items-center gap-2">
          <HeaderChatLink campaignId={chatCampaignId} />
          {onLinkProduct && <HeaderProduct product={product} onLinkProduct={onLinkProduct} />}
        </div>
      </div>

      {/* Only when Meta has something extra to say. Review sits beneath the
          status and never replaces it, because a campaign mid-review still
          spends on ads that already cleared. Its own line, since the label runs
          long. */}
      {(showReview || showNotSpending || stageNote) && (
        <div className="mt-2 flex items-start flex-wrap gap-x-2.5 gap-y-1.5 text-xs text-slate">
          <ReviewChip summary={adReview} />
          {stageNote && !showNotSpending && <span className="text-slate">{stageNote}</span>}
          {showNotSpending && (
            <span className="inline-flex items-center gap-1.5 text-slate">
              <PauseCircleIcon className="w-3.5 h-3.5 text-slate" />
              {deliveryReason}
            </span>
          )}
        </div>
      )}
      {rightSlot}
    </header>
  );
}
