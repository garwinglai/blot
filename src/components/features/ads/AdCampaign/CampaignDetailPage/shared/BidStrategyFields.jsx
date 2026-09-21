"use client";

import {
  SettingField, MoneyInput, SelectDrawer,
} from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";

export const BID_STRATEGIES = [
  { value: "LOWEST_COST_WITHOUT_CAP", label: "Highest volume", description: "Spend the whole budget on as many results as it can get. Cost per result moves with the auction." },
  { value: "COST_CAP", label: "Cost per result goal", description: "Average out to about your number. Meta buys fewer results rather than expensive ones, so it may underspend." },
  { value: "LOWEST_COST_WITH_BID_CAP", label: "Bid cap", description: "A hard ceiling on each auction bid. For buyers who know their numbers — it will not spend the budget if the ceiling is low." },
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
export default function BidStrategyFields({ bidStrategy, bidCapCents, isEditable, onSave, scope = "campaign" }) {
  const strategy = bidStrategy || "LOWEST_COST_WITHOUT_CAP";
  const onAdSet = scope === "adset";

  return (
    <>
      <SettingField
        label={onAdSet ? "Bid strategy" : "Campaign bid strategy"}
        info={onAdSet
          ? "How Meta bids in the auction for this ad set. With ad set budgets Meta takes the bid strategy here rather than on the campaign, and expects every ad set in the campaign to use the same one — so this sets it for all of them."
          : "How Meta bids in the auction. Highest volume spends your budget for as many results as it can get. A goal or a cap holds your cost down and buys fewer."}
      >
        <SelectDrawer
          title={onAdSet ? "Bid strategy" : "Campaign bid strategy"}
          description="How hard Meta bids for each result. The trade is always the same: control your cost and buy less, or spend the budget and let the auction set the price."
          value={strategy}
          options={BID_STRATEGIES}
          disabled={!isEditable}
          onChange={(next) => onSave(next, isCapStrategy(next) ? bidCapCents : null)}
        />
      </SettingField>

      {isCapStrategy(strategy) && (
        <SettingField
          label={strategy === "COST_CAP" ? "Cost per result goal" : "Bid cap"}
          htmlFor={`${scope}-bid-cap`}
          info={strategy === "COST_CAP"
            ? "Meta averages out to about this per result. Set it below what a result is worth to you, or there is no margin in it."
            : "The most Meta will bid in any single auction. It is not a cost per result, and setting it too low stops delivery entirely."}
        >
          <MoneyInput
            id={`${scope}-bid-cap`}
            cents={bidCapCents}
            disabled={!isEditable}
            onSave={(cents) => onSave(strategy, cents)}
          />
        </SettingField>
      )}
    </>
  );
}
