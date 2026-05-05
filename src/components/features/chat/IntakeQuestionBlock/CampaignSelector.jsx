"use client";

import { useState, useMemo } from "react";
import { ArrowPathIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { aggregateCampaignCPA } from "@/lib/ads/business/campaignHistoricalCPA";
import { rollupMetricsFromCampaigns, costLabelForObjective } from "@/lib/ads/business/rollupMetricsFromCampaigns";
import IntakeFooter from "./IntakeFooter";

const fmt = (cents) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Sample-size floor for trusting per-campaign AOV. Matches the global Shopify
// cascade in src/lib/db/aovCascade.js — at N=20 the standard error around the
// mean is ~16% (CV ~0.7 typical for DTC purchase data), giving a ~32% 95% CI.
// Below this we hide the override toggle entirely; the noise outweighs the
// signal vs the product unit price's systematic bias.
const AOV_OVERRIDE_MIN_SAMPLE = 20;

/**
 * Estimate purchase count + AOV from a campaign's insights summary, without
 * a Meta API round-trip. The server-side computeCampaignAov() recomputes the
 * exact value from action_values at plan-generation time; this is just for
 * the UI preview / sample-size gate.
 *
 * For Sales campaigns, costPerResult IS the cost-per-purchase (CPA), and
 * purchaseRoas is revenue/spend, so:
 *   purchases ≈ spend / CPA
 *   AOV       ≈ revenue / purchases = (spend × ROAS) / (spend / CPA) = ROAS × CPA
 */
function estimateAovFromInsights(campaign) {
  const ins = campaign?.insights || {};
  const spend = Number(ins.spend) || 0;
  const cpa = Number(ins.costPerResult) || 0;
  const roas = Number(ins.purchaseRoas) || 0;
  if (spend <= 0 || cpa <= 0 || roas <= 0) return null;
  const purchases = Math.round(spend / cpa);
  if (purchases <= 0) return null;
  const aovDollars = roas * cpa;
  if (aovDollars <= 0) return null;
  return { aovCents: Math.round(aovDollars * 100), sample: purchases };
}

function timeAgo(dateStr) {
  if (!dateStr) return "";
  const days = Math.round((Date.now() - new Date(dateStr).getTime()) / 86400000);
  if (days < 30) return `${days}d ago`;
  if (days < 365) return `${Math.round(days / 30)}mo ago`;
  return `${Math.round(days / 365)}y ago`;
}

/** Map objective to the correct cost metric label. */
const METRIC_LABEL = {
  Conversions: "CPA",
  "Lead Generation": "CPL",
  Traffic: "CPC",
  Awareness: "CPM",
  Engagement: "CPE",
};

/** Map suggestedObjective key to the human-readable objective from transform. */
const OBJECTIVE_TO_LABEL = {
  OUTCOME_SALES: "Conversions",
  OUTCOME_LEADS: "Lead Generation",
  OUTCOME_TRAFFIC: "Traffic",
  OUTCOME_AWARENESS: "Awareness",
  OUTCOME_ENGAGEMENT: "Engagement",
};

/** Reverse map: display label back to Meta objective key. */
const LABEL_TO_OBJECTIVE = Object.fromEntries(
  Object.entries(OBJECTIVE_TO_LABEL).map(([k, v]) => [v, k])
);

/**
 * Multi-select campaign list for the historical data step.
 * Filters by objective, shows correct metric labels, aggregates only matching campaigns.
 */
export default function CampaignSelector({
  campaigns,
  previousIds,
  previousAovOverride,
  suggestedObjective,
  onSelect,
  onSkip,
  onPrev,
  disabled,
  onRefresh,
}) {
  // Derive available objective filters from campaigns
  const objectiveFilters = useMemo(() => {
    const counts = {};
    campaigns.forEach((c) => { counts[c.objective] = (counts[c.objective] || 0) + 1; });
    return Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  }, [campaigns]);

  const defaultFilter = OBJECTIVE_TO_LABEL[suggestedObjective] || "Conversions";
  const [activeFilter, setActiveFilter] = useState(
    objectiveFilters.includes(defaultFilter) ? defaultFilter : objectiveFilters[0] || null
  );

  const filtered = useMemo(
    () => campaigns
      .filter((c) => !activeFilter || c.objective === activeFilter)
      .sort((a, b) => (b.insights?.spend || 0) - (a.insights?.spend || 0)),
    [campaigns, activeFilter]
  );

  const [selected, setSelected] = useState(() => {
    if (previousIds?.length) return new Set(previousIds);
    return new Set();
  });

  const toggle = (id) => setSelected((prev) => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  const selectedCampaigns = campaigns.filter((c) => selected.has(c.id));

  // Aggregate CPA ONLY from campaigns whose objective matches the new campaign.
  // Mixing CPL into a CPA recommendation (or vice versa) produces a nonsense
  // blended number — CPL and CPA aren't comparable units. If zero match,
  // aggregate is null and the budget step falls back to industry benchmarks.
  const matchedCampaigns = useMemo(
    () => selectedCampaigns.filter((c) => c.objectiveRaw === suggestedObjective),
    [selectedCampaigns, suggestedObjective] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const aggregate = useMemo(
    () => matchedCampaigns.length > 0 ? aggregateCampaignCPA(matchedCampaigns) : null,
    [matchedCampaigns] // eslint-disable-line react-hooks/exhaustive-deps
  );

  // Rollup with weighted blending + per-campaign breakdown for the UI.
  // IMPORTANT: matching is against suggestedObjective (Blot's chosen objective for
  // the new campaign), NOT the active filter tab. The active filter is a UX feature
  // for browsing past campaigns; matching for calibration is always against the
  // new campaign's objective so the breakdown reflects what the server will do.
  const rollup = useMemo(
    () => selectedCampaigns.length > 0
      ? rollupMetricsFromCampaigns({ campaigns: selectedCampaigns, currentObjective: suggestedObjective })
      : null,
    [selectedCampaigns, selectedCampaigns.length, suggestedObjective] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const metricLabel = METRIC_LABEL[activeFilter] || "CPA";

  // ─ AOV override eligibility ─────────────────────────────────────────────
  // Only a Sales→Sales campaign can lend its AOV to a new Sales plan: purchase
  // action_values exist only on Sales campaigns. Multi-select is intentionally
  // refused — blending AOV across multiple past campaigns is exactly the
  // "describes nothing useful" failure mode we removed from the global
  // cascade (see src/lib/db/aovCascade.js docstring). Single qualifying
  // selection only.
  const aovEligibleCampaign =
    suggestedObjective === "OUTCOME_SALES" && matchedCampaigns.length === 1
      ? matchedCampaigns[0]
      : null;
  const aovEstimate = aovEligibleCampaign ? estimateAovFromInsights(aovEligibleCampaign) : null;
  const aovEligible =
    !!aovEligibleCampaign && !!aovEstimate && aovEstimate.sample >= AOV_OVERRIDE_MIN_SAMPLE;

  // Default ON for first-time eligibility; preserve user choice on edit/back.
  const [aovOverrideOptIn, setAovOverrideOptIn] = useState(() => {
    if (previousAovOverride && typeof previousAovOverride.optIn === "boolean") {
      return previousAovOverride.optIn;
    }
    return true;
  });

  const handleContinue = () => {
    if (selected.size === 0) { onSkip(); return; }
    // Only emit override when ALL gates pass: eligible + user opted in.
    // Storing the campaign id (not the estimated AOV) — the server fetches
    // exact AOV via computeCampaignAov() at plan-generation time so the
    // value is fresh, not a stale UI snapshot.
    const aovOverride = aovEligible && aovOverrideOptIn
      ? {
          optIn: true,
          campaignId: aovEligibleCampaign.id,
          campaignName: aovEligibleCampaign.name,
        }
      : null;
    onSelect({
      // Store FULL campaign objects (with insights) so the server-side rollup
      // can compute calibrated metrics without re-fetching from Meta.
      selectedCampaigns,
      campaignCount: selectedCampaigns.length,
      matchedCampaignCount: matchedCampaigns.length,
      // aggregateCPA is null when no selections match the new campaign's objective —
      // downstream budget recommendation falls back to industry benchmarks instead
      // of blending unrelated CPL/CPA data.
      aggregateCPA: aggregate,
      objectiveKey: suggestedObjective,
      label: `${selectedCampaigns.length} campaign(s) selected`,
      dataSource: "campaign_history",
      aovOverride,
    });
  };

  return (
    <div className="space-y-3">
      {/* Objective filter tabs — selections clear on switch because calibration
          metrics (CTR/CVR/CPM) are objective-specific and can't transfer across goals. */}
      {objectiveFilters.length > 1 && (
        <div className="flex items-center gap-1 overflow-x-auto">
          {objectiveFilters.map((obj) => (
            <button key={obj} type="button" onClick={() => { setActiveFilter(obj); setSelected(new Set()); }}
              className={`text-[11px] px-2.5 py-1 rounded-full border whitespace-nowrap transition-colors ${
                activeFilter === obj ? "border-ink bg-ink text-paper" : "border-slate/20 text-slate/60 hover:border-slate/40"
              }`}>{obj}</button>
          ))}
        </div>
      )}

      {/* Summary bar — ROAS only shown for Sales (no revenue tracking on Lead/Traffic/etc.) */}
      <div className="flex items-center gap-2 text-[12px] text-ink/60 px-1">
        <span className="font-medium text-ink">{selectedCampaigns.length} selected</span>
        {aggregate?.purchaseCpaCents > 0 && <span>avg {metricLabel} {fmt(aggregate.purchaseCpaCents)}</span>}
        {suggestedObjective === "OUTCOME_SALES" && aggregate?.weightedRoas > 0 && (
          <span>ROAS {aggregate.weightedRoas.toFixed(1)}x</span>
        )}
        {onRefresh && (
          <button type="button" onClick={onRefresh}
            className="ml-auto flex items-center gap-1 text-[11px] text-slate/50 hover:text-slate/70 transition-colors">
            <ArrowPathIcon className="w-3 h-3" />
            Refresh
          </button>
        )}
      </div>

      {/* Campaign list */}
      <div className="relative">
        <div className={`space-y-1 overflow-y-auto ${filtered.length > 4 ? "max-h-52 pb-4" : ""}`}>
          {filtered.map((c) => (
            <CampaignRow key={c.id} campaign={c} checked={selected.has(c.id)}
              metricLabel={metricLabel} onToggle={() => toggle(c.id)} disabled={disabled} />
          ))}
        </div>
        {filtered.length > 4 && (
          <div className="absolute bottom-0 left-0 right-0 h-8 bg-gradient-to-t from-paper to-transparent pointer-events-none" />
        )}
      </div>

      {/* Rollup breakdown — shows the user how their selections will be blended */}
      {rollup && rollup.campaignCount > 0 && <RollupBreakdown rollup={rollup} />}

      {/* AOV override opt-in — only when a single qualifying Sales campaign with
          enough purchase volume is selected. Hidden otherwise so multi-select
          and low-sample cases don't surface a misleading offer. */}
      {aovEligible && (
        <AovOverrideToggle
          campaign={aovEligibleCampaign}
          estimate={aovEstimate}
          optIn={aovOverrideOptIn}
          onChange={setAovOverrideOptIn}
        />
      )}

      <IntakeFooter onBack={onPrev} onContinue={handleContinue} continueLabel={selected.size > 0 ? "Continue" : "Skip"} disabled={disabled} />
    </div>
  );
}

function RollupBreakdown({ rollup }) {
  const hasMatched = rollup.matchedObjectiveCount > 0;
  // Dynamic cost label per the rollup's objective (CPA for SALES, CPL for LEADS, etc.)
  const costLabel = rollup.costLabel || "Cost/result";

  // Edge case: user picked campaigns but none match the current objective.
  // This shouldn't normally happen now that filter tabs auto-clear, but it can
  // occur on edit/back navigation. Surface it explicitly.
  if (!hasMatched) {
    const noun = rollup.campaignCount === 1 ? "campaign" : "campaigns";
    return (
      <div className="rounded-lg border border-slate/15 bg-slate/[0.03] p-3">
        <div className="flex items-start gap-2">
          <ExclamationTriangleIcon className="w-3.5 h-3.5 shrink-0 mt-0.5 text-plum/70" />
          <div className="space-y-1.5">
            <p className="text-[12px] font-medium text-ink leading-snug">
              Blot can&apos;t calibrate from your selected {noun}.
            </p>
            <ul className="text-[11px] text-ink/65 leading-snug space-y-1 list-disc pl-3.5 marker:text-ink/30">
              <li>Different objective — CTR, CVR, and CPM behave differently</li>
              <li>Blot will use industry benchmarks instead</li>
            </ul>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-slate/15 bg-slate/3 p-2.5 space-y-2">
      <div className="flex items-center justify-between text-[11px] text-ink/50 font-medium uppercase tracking-wide">
        <span>How Blot will use these</span>
        <span>{rollup.matchedObjectiveCount} of {rollup.campaignCount} contributing</span>
      </div>

      {/* Blended values + range */}
      <div className="space-y-1">
        {rollup.blendedCpmCents != null && (
          <BlendLine label="CPM" value={fmt(rollup.blendedCpmCents)} />
        )}
        {rollup.blendedCtrPct != null && (
          <BlendLine label="CTR" value={`${rollup.blendedCtrPct}%`} />
        )}
        {rollup.blendedCvrPct != null && (
          <BlendLine label="Conversion rate" value={`${rollup.blendedCvrPct}%`} />
        )}
        {rollup.matchedCostPerResultCents != null && (
          <BlendLine label={costLabel} value={fmt(rollup.matchedCostPerResultCents)} />
        )}
        {rollup.rangeCostPerResult && (
          <BlendLine
            label={`${costLabel} range`}
            value={`${fmt(rollup.rangeCostPerResult.low)} – ${fmt(rollup.rangeCostPerResult.high)}`}
            muted
          />
        )}
      </div>

      {/* Soft warnings */}
      {rollup.wideSpread && (
        <div className="flex items-start gap-2 rounded-md border border-slate/15 bg-paper px-2.5 py-2">
          <ExclamationTriangleIcon className="w-3.5 h-3.5 shrink-0 mt-0.5 text-plum/70" />
          <div className="space-y-1">
            <p className="text-[11px] font-medium text-ink leading-snug">
              These campaigns vary widely.
            </p>
            <ul className="text-[11px] text-ink/65 leading-snug space-y-0.5 list-disc pl-3.5 marker:text-ink/30">
              <li>Wide spread can skew calibration</li>
              <li>Deselect outliers that aren&apos;t representative</li>
            </ul>
          </div>
        </div>
      )}

      {rollup.matchedObjectiveCount < rollup.campaignCount && (
        <p className="text-[10px] text-ink/40 leading-snug">
          {rollup.campaignCount - rollup.matchedObjectiveCount} of your selections don&apos;t match
          this campaign&apos;s objective and will be ignored. Calibration metrics
          can&apos;t transfer across objectives (CTR, CVR, and CPM behave differently).
        </p>
      )}

      <p className="text-[10px] text-ink/40 leading-snug">
        Recent and high-spend campaigns weigh more in the blend.
      </p>
    </div>
  );
}

function BlendLine({ label, value, muted }) {
  return (
    <div className="flex items-center justify-between text-[12px]">
      <span className={muted ? "text-ink/40" : "text-ink/60"}>{label}</span>
      <span className={`font-medium tabular-nums ${muted ? "text-ink/40" : "text-ink/80"}`}>{value}</span>
    </div>
  );
}

function AovOverrideToggle({ campaign, estimate, optIn, onChange }) {
  return (
    <div className="rounded-lg border border-plum/25 bg-plum/[0.04] p-3 space-y-2">
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0 space-y-1">
          <p className="text-[12px] font-medium text-ink leading-snug">
            Use this campaign&apos;s actual AOV for projections?
          </p>
          <p className="text-[11px] text-ink/65 leading-snug">
            <span className="font-medium tabular-nums text-ink">{fmt(estimate.aovCents)}</span>
            {" "}from ~{estimate.sample} purchase{estimate.sample === 1 ? "" : "s"} on{" "}
            <span className="text-ink/80">{campaign.name}</span>. Reflects actual basket revenue
            (bundles, discounts, multi-item orders) better than your product&apos;s unit price.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={optIn}
          onClick={() => onChange(!optIn)}
          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
            optIn ? "bg-plum" : "bg-slate/25"
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
              optIn ? "translate-x-4" : "translate-x-0.5"
            }`}
          />
        </button>
      </div>
    </div>
  );
}

function CampaignRow({ campaign, checked, metricLabel, onToggle, disabled }) {
  const ins = campaign.insights || {};
  // Cost label for THIS row's campaign — derived from its own objective so a
  // mixed list (Sales tab showing Sales rows, etc.) labels each row correctly.
  const rowCostLabel = costLabelForObjective(campaign.objectiveRaw) || metricLabel;
  // ROAS only meaningful for Sales campaigns (no revenue events for Lead/Traffic/etc.)
  const showRoas = campaign.objectiveRaw === "OUTCOME_SALES" && ins.purchaseRoas > 0;
  return (
    <button type="button" onClick={onToggle} disabled={disabled}
      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg border text-left transition-colors ${
        checked ? "border-ink bg-ink/5" : "border-slate/15 hover:border-slate/30"
      }`}>
      <div className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
        checked ? "bg-plum border-plum" : "border-slate/40"
      }`}>
        {checked && <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="text-[13px] font-medium text-ink truncate">{campaign.name}</span>
          <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
            campaign.status === "Active" ? "bg-emerald-100 text-emerald-700" : "bg-slate/10 text-slate/60"
          }`}>{campaign.status}</span>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate/50 mt-0.5">
          <span>{fmt(ins.spend)} spent</span>
          {ins.costPerResult > 0 && <span>{rowCostLabel} {fmt(ins.costPerResult)}</span>}
          {showRoas && <span>{ins.purchaseRoas.toFixed(1)}x ROAS</span>}
          <span>{timeAgo(campaign.updatedTime || campaign.startTime)}</span>
        </div>
      </div>
    </button>
  );
}
