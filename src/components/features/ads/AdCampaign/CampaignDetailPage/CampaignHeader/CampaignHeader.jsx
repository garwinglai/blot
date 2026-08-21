"use client";

import { PauseCircleIcon } from "@heroicons/react/24/solid";
import StatusDot from "../../CampaignsPage/StatusDot";
import HeaderProduct from "./HeaderProduct";
import HeaderChatLink from "./HeaderChatLink";
import { CampaignStatusActions, controlKeyFor } from "../CampaignStatus";
import { getDeliveryReason, statusKey } from "./deliveryStatus";
import ReviewChip from "./ReviewChip";
import { reviewChipLabel } from "@/lib/ads/adReviewStatus";
import { InlineNameEditor } from "@/components/ui/InlineNameEditor";

/**
 * One row for identity: the switch, the name, the status, and the product on the
 * far right.
 *
 * ⚠️ THE STATUS USED TO OWN A ROW OF ITS OWN AND DELIBERATELY DOESN'T ANYMORE.
 * Four stacked header bands put ~45% of the panel above the first number, and
 * the row that went was the one carrying a single pill. Switch, name and status
 * are one thought — "this campaign, and whether it's running" — so they read as
 * one line, and everything the header no longer spends is a table row you can
 * see without scrolling.
 *
 * ⚠️ IT IS NOT A PILL AND IT IS NOT A NUMBER. The pill made a badge out of three
 * words and was the loudest thing on a page whose job is showing figures. The
 * spend and cost-per-result that briefly sat here are gone for a different
 * reason: they move with the date filter, so the same line said different things
 * depending on a control two rows below (and on Blot's Analysis that control
 * isn't even on screen). Status doesn't move with the filter. Money does, and it
 * belongs where its window is visible.
 *
 * ⚠️ DO NOT MERGE THIS INTO THE TABS ROW. That was tried on paper and dies on
 * the Analysis tab, where the same row already carries the history dropdown and
 * the Reanalyze button: it wraps straight back to four bands and the saving is
 * imaginary. Identity here, navigation and per-tab controls there.
 *
 * Shared with the plan brief (CampaignDetailContent renders one header for
 * both), so the two surfaces cannot drift apart.
 */
export default function CampaignHeader({ campaign, product, onLinkProduct, wentLiveAt, onRename = null, canEditName = false, rightSlot = null, chatCampaignId = null, goLive = null, adReview = null }) {
  const key = statusKey(campaign, wentLiveAt);
  // Why isn't it delivering, from real signals (effective status + Meta issues)
  // rather than the lifetime-spend `isSpending` flag, which isn't wired on the
  // single-campaign fetch. Only surfaced when the user meant it to run (or Meta
  // flagged an issue) — a deliberately paused campaign needs no callout.
  const deliveryReason = getDeliveryReason(campaign.effectiveStatus, campaign.hasIssues, campaign.issuesInfo);
  const showNotSpending = !!deliveryReason && (campaign.configuredStatus === "ACTIVE" || campaign.hasIssues);
  // Asked here as well as inside ReviewChip so the line that would hold it can
  // decide whether to exist at all. A row rendered for a component that returns
  // null is a row of whitespace nobody asked for.
  const showReview = !!reviewChipLabel(adReview);

  return (
    <header className="mb-3 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex items-center gap-2.5 min-w-0">
          {/* The page's own switch, left of the name it acts on. It carries no
              word: the status on its right already says whether this thing is
              running, and saying it twice on one line was most of what made this
              header feel crowded.

              ⚠️ KEYED ON controlKeyFor, NOT ON `key`. `key` is the delivery
              status that drives the dot, and a campaign in Meta's review queue
              reads "draft" there — which would take the stop control away for
              the whole review window. The switch reads what the owner SET. A
              plan that was never pushed has nothing on Meta to start or stop, so
              it correctly gets nothing. */}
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

          {/* Glued to the name rather than pushed to the right edge, so "which
              campaign, is it running" stays one glance at every panel width.

              ⚠️ h-7 IS THE TITLE'S LINE BOX, AND THAT IS WHY IT SITS STRAIGHT.
              `items-center` centres each flex item on its own height, so a 16px
              run of 12px text next to a 28px line of 18px text centres on a
              different middle and reads a pixel or two high. Giving the status
              the same 28px box as the h1 makes the two centres the same centre.
              If the title's type scale changes, this changes with it. */}
          <span className="shrink-0 flex h-7 items-center">
            <StatusDot status={key} variant="inline" />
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
          status and never replaces it: a campaign mid-review is genuinely live
          and genuinely spending on whichever ads already cleared, and only the
          queued ones can't run. It gets its own line rather than the title row
          because its label runs long ("Meta is reviewing 2 of 3 ads, up to 24
          hours") and would crush the name it sat beside. */}
      {(showReview || showNotSpending) && (
        <div className="mt-2 flex items-center flex-wrap gap-x-2.5 gap-y-1.5 text-xs text-slate">
          <ReviewChip summary={adReview} />
          {showNotSpending && (
            <span className="inline-flex items-center gap-1.5 text-slate">
              <PauseCircleIcon className="w-3.5 h-3.5 text-slate/60" />
              {deliveryReason}
            </span>
          )}
        </div>
      )}
      {rightSlot}
    </header>
  );
}
