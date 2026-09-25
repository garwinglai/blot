"use client";

import { useMemo, useState } from "react";
import { ChoiceList, ChoiceRow, StatusDot } from "@/components/features/chat/ChoiceList";
import CampaignSearchField from "./CampaignSearchField";
import CampaignListFooter from "./CampaignListFooter";
import useCampaignRows from "./useCampaignRows";

// Past this many campaigns the picker gets a search box and starts scrolling
// instead of pushing the chat input off the screen.
const LONG_LIST_AT = 6;

function formatSpend(cents) {
  if (cents === null || cents === undefined || cents === "") return null;
  const amount = parseInt(cents, 10);
  if (Number.isNaN(amount)) return null;
  return `$${(amount / 100).toFixed(2)} spent`;
}

function matches(campaign, query) {
  return [campaign.name, campaign.objective, campaign.status]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .includes(query);
}

export default function CampaignSelectionChoice({
  campaigns = [],
  totalCount,
  hasMore,
  adAccountId,
  onSelect,
  disabled,
  /**
   * ⚠️ THE CARD HAS TO SAY WHAT IT IS FOR. `ChoiceList`'s `label` is an `aria-label` and
   * nothing else, so this list rendered with no visible explanation at all — two campaign
   * rows appearing under a paragraph about page speed. The owner's note: "randomly shows
   * the picker without asking or telling the user why."
   *
   * The asking tool already writes that sentence (`display_text`); it was only ever used
   * as the text of the message SENT when a row is clicked, so nobody ever read it before
   * deciding. A label on the card cannot be forgotten the way a line of prose can.
   */
  prompt,
}) {
  const [query, setQuery] = useState("");
  const { rows, limit, loading, error, hasUnloaded, loadRest, revealMore } = useCampaignRows({
    campaigns,
    hasMore,
    adAccountId,
  });

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((c) => matches(c, q));
  }, [rows, query]);

  const visible = filtered.slice(0, limit);
  const hiddenLocally = filtered.length - visible.length;
  const canLoadMore = hiddenLocally > 0 || hasUnloaded;
  const total = Math.max(totalCount || 0, rows.length);
  const isLongList = rows.length > LONG_LIST_AT || Boolean(hasMore);

  // One handler for both the footer button and hitting the bottom of the scroll
  // area: reveal what's already loaded, and only go back to Meta once that runs out.
  const loadMore = () => {
    if (loading) return;
    if (hiddenLocally > 0) revealMore();
    else if (hasUnloaded) loadRest();
  };

  const handleScroll = (e) => {
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight > 32) return;
    if (canLoadMore) loadMore();
  };

  // Filtering only means something once every campaign is in hand, so the first
  // keystroke pulls the rest.
  const handleQuery = (next) => {
    setQuery(next);
    if (next.trim() && hasUnloaded) loadRest();
  };

  if (!campaigns.length) return null;

  return (
    <div className="flex flex-col gap-2 items-start">
      {/*
        * ⚠️ NOT `text-silver`. silver is a BORDER token and globals.css says so in
        * capitals: it is exempt from the AA floor and measures 1.38 on the chat ground,
        * which is a divider, not something anybody can read. This line is the only
        * explanation of what the card is for, so rendering it invisible undid the whole
        * fix it was added for. The owner, looking at it live: "you see how the text fades
        * away that's above the picker."
        */}
      {prompt && (
        <p className="text-sm text-ink">{prompt}</p>
      )}
      <ChoiceList label={prompt || "Choose a campaign"} className="w-full">
        {isLongList && (
          <CampaignSearchField
            value={query}
            onChange={handleQuery}
            shown={visible.length}
            total={total}
          />
        )}
        <div
          onScroll={isLongList ? handleScroll : undefined}
          // `overscroll-y-contain` for the same reason the thinking checklist has it: this
          // is a capped scroller sitting INSIDE the conversation, so without it a scroll
          // that runs off the end of the campaign list chains into the chat behind it, and
          // useHomeScroll reads that as the reader leaving and stops following the reply.
          className={`flex flex-col divide-y divide-silver/25 ${
            isLongList ? "max-h-[320px] overflow-y-auto overscroll-y-contain" : ""
          }`}
        >
          {visible.map((campaign) => (
            <ChoiceRow
              key={campaign.id}
              title={campaign.name}
              disabled={disabled}
              onSelect={() => onSelect?.({ id: campaign.id, name: campaign.name })}
              trailing={
                formatSpend(campaign.spend) && (
                  <span className="text-[13px] leading-snug text-slate tabular-nums">
                    {formatSpend(campaign.spend)}
                  </span>
                )
              }
            >
              <span className="flex items-center gap-2 text-[13px] leading-snug text-slate">
                <StatusDot status={campaign.status} />
                {/*
                  * `detail` is what the asking tool wants shown instead of the bare
                  * objective — results, days live, cost each. "Which campaign is the
                  * fair comparison" is unanswerable from a name and a status dot.
                  */}
                {campaign.detail
                  ? <span>{campaign.detail}</span>
                  : campaign.objective && <span>{campaign.objective}</span>}
              </span>
            </ChoiceRow>
          ))}
          {!visible.length && !loading && (
            <p className="px-4 py-6 text-center text-[13px] text-slate">
              No campaign matches that name.
            </p>
          )}
          {(canLoadMore || loading || error) && (
            <CampaignListFooter
              loading={loading}
              error={error}
              remaining={hiddenLocally > 0 ? hiddenLocally : Math.max(total - rows.length, 0)}
              onLoadMore={loadMore}
            />
          )}
        </div>
      </ChoiceList>
    </div>
  );
}
