"use client";

import CampaignStatusActions from "./CampaignStatusActions";
import { actionsForStatus } from "./campaignStatusActions";

/**
 * The pinned bar on the campaign page carrying its one lever: running or not.
 *
 * ⚠️ THE CAMPAIGN PAGE IS LONG, and the header scrolls away behind the metrics,
 * the charts and the per-ad tables. The control that stops a campaign spending
 * money should not require scrolling back up to find, so it is pinned where the
 * plan's own wizard footer sits — the same place on the same panel, so the two
 * surfaces feel like one product rather than two screens that happen to share a
 * campaign.
 *
 * Renders nothing when there is nothing on Meta to start or stop, so a draft
 * campaign page has no empty bar.
 */
export default function CampaignStatusFooter({ statusKey, status, error, onAction, statusLabel }) {
  if (!actionsForStatus(statusKey).length || !onAction) return null;

  return (
    <div className="shrink-0 border-t border-ink/10 bg-paper/95 px-3 py-2.5 backdrop-blur">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-[12px] text-slate">{statusLabel}</p>
        <CampaignStatusActions
          statusKey={statusKey}
          status={status}
          error={error}
          onAction={onAction}
        />
      </div>
    </div>
  );
}
