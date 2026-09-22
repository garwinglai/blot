"use client";

import {
  SettingField, MoneyInput, SelectDrawer,
} from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import { labelBidStrategy } from "@/lib/ads/plan/planBidStrategy";

// The names come from planBidStrategy so this picker and every surface that reports a
// bid strategy back call it the same thing. The descriptions belong here.
export const BID_STRATEGIES = [
  { value: "LOWEST_COST_WITHOUT_CAP", label: labelBidStrategy("LOWEST_COST_WITHOUT_CAP"), description: "Spend the whole budget on as many results as it can get. Cost per result moves with the auction." },
  { value: "COST_CAP", label: labelBidStrategy("COST_CAP"), description: "Average out to about your number. Meta buys fewer results rather than expensive ones, so it may underspend." },
  { value: "LOWEST_COST_WITH_BID_CAP", label: labelBidStrategy("LOWEST_COST_WITH_BID_CAP"), description: "A hard ceiling on each auction bid. For buyers who know their numbers — it will not spend the budget if the ceiling is low." },
];

export const isCapStrategy = (s) => s === "COST_CAP" || s === "LOWEST_COST_WITH_BID_CAP";

/**
 * How hard Meta bids, and the amount a cap strategy needs.
 *
 * ⚠️ ONE DECISION THAT LIVES IN TWO PLACES, BECAUSE META PUTS IT IN TWO PLACES.
 * Under a campaign budget the bid strategy belongs to the campaign; under ad set
 * budgets Meta takes it on each ad set. It is still ONE stored value and one
 * write either way — Meta wants every ad set in a campaign bidding the same, and
 * a campaign whose sets disagree is a test that can't be read.
 */
export default function BidStrategyFields({ bidStrategy, bidCapCents, isEditable, lock = null, onSave, scope = "campaign" }) {
  const strategy = bidStrategy || "LOWEST_COST_WITHOUT_CAP";
  const onAdSet = scope === "adset";

  return (
    <>
      <SettingField
        label={onAdSet ? "Bid strategy" : "Campaign bid strategy"}
        lock={lock}
        info={onAdSet
          ? "How much Meta is willing to bid to show your ad. With ad set budgets Meta reads this from the ad set and expects all of them to match, so changing it here changes every one."
          : "How much Meta is willing to bid to show your ad. Highest volume spends your whole budget on as many results as it can get. A goal or a cap keeps your cost per result down and usually buys fewer."}
      >
        <SelectDrawer
          title={onAdSet ? "Bid strategy" : "Campaign bid strategy"}
          description="How hard Meta bids for each result. The trade is always the same: control your cost and buy less, or spend the budget and let the auction set the price."
          value={strategy}
          options={BID_STRATEGIES}
          disabled={!isEditable || !!lock}
          onChange={(next) => onSave(next, isCapStrategy(next) ? bidCapCents : null)}
        />
      </SettingField>

      {isCapStrategy(strategy) && (
        <SettingField
          label={strategy === "COST_CAP" ? "Cost per result goal" : "Bid cap"}
          htmlFor={`${scope}-bid-cap`}
          lock={lock}
          info={strategy === "COST_CAP"
            ? "What you want a result to cost on average. Meta goes over on some and under on others, so set it below what a result is actually worth to you."
            : "The most Meta will bid for a single chance to show your ad. This is not what a result costs, and setting it too low can stop your ads showing at all."}
        >
          <MoneyInput
            id={`${scope}-bid-cap`}
            cents={bidCapCents}
            disabled={!isEditable || !!lock}
            onSave={(cents) => onSave(strategy, cents)}
          />
        </SettingField>
      )}
    </>
  );
}
