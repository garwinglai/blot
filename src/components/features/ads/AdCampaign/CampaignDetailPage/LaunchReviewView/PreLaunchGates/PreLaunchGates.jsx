"use client";

import { useState } from "react";
import { useLaunchChecks } from "@/hooks/launch/useLaunchChecks";
import GateRow from "./GateRow";
import MetaAccountGate from "./MetaAccountGate";
import FacebookPageGate from "./FacebookPageGate";
import FundingSourceGate from "./FundingSourceGate";
import PixelGate from "./PixelGate";
import LeadFormGate from "./LeadFormGate";
import DestinationGate from "./DestinationGate";
import ConversionEventGate from "./ConversionEventGate";
import GateRowSkeleton from "./GateRowSkeleton";

// Orchestrates the pre-launch checklist. Reads Meta-side gates from
// useLaunchChecks and appends two locally-known rows (special category ack,
// creatives ready) so the user sees one unified list of "before you launch"
// requirements. Every row always renders — unchecked rows simply stay
// outlined so the user can see exactly what's left.
//
// The launch-disable wiring lives on the builder's footer — this component just
// SHOWS the state; the footer reads useLaunchChecks(planId) too.
//
// ⚠️ `locked` (the plan is already pushed) strips every row action. Re-pinning
// the ad account, pixel, or page after push moves the plan's record without
// moving the campaign, and the plan is the contract push, the analyzer, and later
// edits read. Rows still render and re-check live. GateRow enforces this.

const COMPONENT_BY_ID = {
  meta_account: MetaAccountGate,
  facebook_page: FacebookPageGate,
  funding_source: FundingSourceGate,
  pixel: PixelGate,
  conversion_event: ConversionEventGate,
  lead_form: LeadFormGate,
  destination: DestinationGate,
};

export default function PreLaunchGates({
  planId,
  planVersion = null,
  locked = false,
  complianceRequired = false,
  complianceAck = false,
  onComplianceAck = null,
  creativesReady = false,
  creativesCompleteCount = 0,
  creativesTotal = 0,
  adSetCoverage = null,
  onGoToForm = null,
  onGoToAd = null,
}) {
  const { gates, isLoading, error, refresh, allHardGatesPassed } =
    useLaunchChecks(planId, planVersion);

  // Local loading state for the Refresh button. Tied to explicit clicks
  // only — background SWR revalidations (window-focus on Space switch,
  // stale-while-revalidate, etc.) silently update gate data without
  // flipping the button into "Checking…".
  const [manualRefreshing, setManualRefreshing] = useState(false);

  async function handleManualRefresh() {
    if (manualRefreshing) return;
    setManualRefreshing(true);
    try {
      await refresh();
    } finally {
      setManualRefreshing(false);
    }
  }

  // Keep the heading and reserve the rows: the answer takes a few seconds (the
  // conversion-event gate reads 28 days of pixel history) and a section that
  // materialises out of nothing shoves everything below it down.
  if (isLoading) {
    return (
      <section>
        <div className="mb-3">
          <h3 className="text-[15px] font-semibold text-ink">{locked ? "Launch checks" : "Before you can launch"}</h3>
          <p className="mt-0.5 text-[12px] text-slate">Checking your Meta setup…</p>
        </div>
        <GateRowSkeleton />
      </section>
    );
  }
  if (error) {
    return (
      <div className="text-[12px] text-slate">
        Launch checks failed: {error.message}{" "}
        <button type="button" onClick={refresh} className="text-plum hover:underline ml-1">
          Retry
        </button>
      </div>
    );
  }

  // Live readiness from the cohort_drafts row, which updates the moment the user
  // edits the Creatives tab. generated_ads is a frozen bridge snapshot and would
  // leave the gate stuck.
  const creativesOk = !!creativesReady && creativesTotal > 0;
  const complianceOk = complianceRequired ? !!complianceAck : true;

  // Per-ad-set coverage — only meaningful with more than one ad set. A single
  // consolidated set is already covered by "Creatives ready", so the row would
  // just be a duplicate. With >1 set, each must carry at least one complete ad.
  const multiAdSet = (adSetCoverage?.total || 0) > 1;
  const adSetsCoveredOk = !multiAdSet || !!adSetCoverage?.allCovered;

  const localAllOk =
    allHardGatesPassed && creativesOk && adSetsCoveredOk && (!complianceRequired || complianceOk);

  /**
   * Two merges, so the list is checks the owner recognises rather than checks we
   * happen to run.
   *
   * ⚠️ NEITHER DROPS A CHECK. Both still run server-side and both still block the
   * push — only the row is folded, and only while the folded-in check PASSES. A
   * gate that can stop a launch is never invisible.
   *
   * 1. Ad account + Facebook page are one thing to the owner ("is Meta hooked
   *    up"). When both are settled they share a row. A page that is NOT settled
   *    keeps its own row, because it has its own fix.
   * 2. "Every ad has a link" is about the ads, and the link is edited on the ad,
   *    so it rides the Ads row. An ad can be complete and still have no
   *    Destination, so this is a fold, not a deletion: when it fails, the Ads row
   *    becomes that failure and carries its "Add the link" button.
   */
  const gateById = Object.fromEntries((gates || []).map((g) => [g.id, g]));
  const pageGate = gateById.facebook_page;
  const destinationGate = gateById.destination;
  const mergePage = !!(gateById.meta_account?.ok && pageGate?.ok);
  const showDestinationAsAdsRow = !!destinationGate && !destinationGate.ok && creativesOk;

  const rowGates = (gates || []).filter((g) => {
    if (g.id === "facebook_page") return !mergePage;
    if (g.id === "destination") return false;
    return true;
  });

  // Post-push the list is a record, not a to-do — so it stops giving orders.
  const subtext = locked
    ? "This campaign is already on Meta, so these are locked to what it launched with."
    : localAllOk
      ? "All clear. Ready to push to Meta."
      : "Finish these to push your plan to Meta.";

  return (
    <section>
      <div className="flex items-center justify-between mb-3">
        <div>
          <h3 className="text-[15px] font-semibold text-ink">{locked ? "Launch checks" : "Before you can launch"}</h3>
          <p className="text-[12px] text-slate mt-0.5">{subtext}</p>
        </div>
        <button
          type="button"
          onClick={handleManualRefresh}
          disabled={manualRefreshing}
          className="shrink-0 text-[11px] font-medium px-3 py-1.5 rounded-md border border-ink/15 text-slate hover:text-ink hover:bg-coal/[0.03] transition-colors inline-flex items-center gap-1.5 disabled:opacity-60 disabled:cursor-not-allowed"
          aria-label="Refresh checks"
        >
          {manualRefreshing && (
            <span className="w-3 h-3 rounded-full border-2 border-slate border-t-transparent animate-spin" />
          )}
          {manualRefreshing ? "Checking…" : "Refresh"}
        </button>
      </div>
      {/* One card, one row per check — the same chrome Plan and Setup use, so
          Review reads as the same surface. @container here (not on the page) so
          the rows break against the CARD's width. */}
      <div className="@container overflow-hidden rounded-lg border border-slate/15 border-l-2 border-l-plum/30 bg-paper">
        {rowGates.map((g) => {
          const Component = COMPONENT_BY_ID[g.id];
          if (!Component) return null;
          // Every gate that fixes itself in-app (embedded-signup popup for
          // meta/page, modal pixel-picker for pixel) needs the refresh
          // callback to flip its row after success. funding_source remains
          // refresh-on-focus only — its action is offsite at Meta Billing.
          // The pixel + account pickers also get planId so the selection pins
          // into THIS plan (the approved plan is the contract push executes) —
          // a multi-account user picks which account this campaign runs on.
          const extraProps =
            g.id === "pixel" || g.id === "meta_account" || g.id === "conversion_event"
              ? { onConnected: refresh, planId }
              : g.id === "lead_form"
                ? { onGoToForm }
                : g.id === "destination"
                  ? { onGoToAd }
                  : g.id === "facebook_page"
                    ? { onConnected: refresh }
                    : null;
          // Merged row: one label for the one thing it answers, and both facts.
          const gate = g.id === "meta_account" && mergePage
            ? {
                ...g,
                label: "Meta account",
                value: [g.value, pageGate.value].filter(Boolean).join(" · "),
              }
            : g;
          return <Component key={g.id} gate={gate} locked={locked} {...extraProps} />;
        })}
        {complianceRequired && (
          <GateRow
            label="Special category"
            title="Special category acknowledged"
            value="Acknowledged"
            detail={
              complianceOk
                ? "You've confirmed you'll comply with Meta's policies for this industry."
                : "Your industry may fall under Meta's special ad categories. Acknowledge to continue."
            }
            ok={complianceOk}
            locked={locked}
            cta={
              !complianceOk && onComplianceAck
                ? { label: "I acknowledge", onClick: onComplianceAck }
                : null
            }
          />
        )}
        {showDestinationAsAdsRow ? (
          <DestinationGate gate={destinationGate} onGoToAd={onGoToAd} locked={locked} label="Ads" />
        ) : (
        <GateRow
          label="Ads"
          title="Creatives ready"
          value={creativesOk ? `${creativesCompleteCount} ready to push` : null}
          detail={
            creativesOk
              ? `${creativesCompleteCount} ad${creativesCompleteCount === 1 ? "" : "s"} ready to push.`
              : creativesTotal > 0
                ? `${creativesCompleteCount} of ${creativesTotal} ad${creativesTotal === 1 ? "" : "s"} complete. Finish the rest in the Creatives step.`
                : "No ads drafted yet. Build at least one creative before launching."
          }
          ok={creativesOk}
        />
        )}
        {multiAdSet && (
          <GateRow
            label="Ad set coverage"
            title="Every ad set has ads"
            value={adSetsCoveredOk ? `All ${adSetCoverage?.total} ad sets covered` : null}
            detail={
              adSetsCoveredOk
                ? `All ${adSetCoverage.total} ad sets have at least one ad.`
                : `${adSetCoverage.uncovered.map((u) => u.name).join(", ")} ${
                    adSetCoverage.uncovered.length === 1 ? "has" : "have"
                  } no ads yet. Add at least one in the Ads step.`
            }
            ok={adSetsCoveredOk}
          />
        )}
      </div>
    </section>
  );
}
