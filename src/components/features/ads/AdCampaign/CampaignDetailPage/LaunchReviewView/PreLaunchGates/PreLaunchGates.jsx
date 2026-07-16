"use client";

import { useState } from "react";
import { useLaunchChecks } from "@/hooks/launch/useLaunchChecks";
import GateRow from "./GateRow";
import MetaAccountGate from "./MetaAccountGate";
import FacebookPageGate from "./FacebookPageGate";
import FundingSourceGate from "./FundingSourceGate";
import PixelGate from "./PixelGate";
import LeadFormGate from "./LeadFormGate";

// Orchestrates the pre-launch checklist. Reads Meta-side gates from
// useLaunchChecks and appends two locally-known rows (special category ack,
// creatives ready) so the user sees one unified list of "before you launch"
// requirements. Every row always renders — unchecked rows simply stay
// outlined so the user can see exactly what's left.
//
// The launch-disable wiring lives on WizardFooter — this component just
// SHOWS the state; the footer reads useLaunchChecks(planId) too.

const COMPONENT_BY_ID = {
  meta_account: MetaAccountGate,
  facebook_page: FacebookPageGate,
  funding_source: FundingSourceGate,
  pixel: PixelGate,
  lead_form: LeadFormGate,
};

export default function PreLaunchGates({
  planId,
  complianceRequired = false,
  complianceAck = false,
  onComplianceAck = null,
  creativesReady = false,
  creativesCompleteCount = 0,
  creativesTotal = 0,
  adSetCoverage = null,
  onGoToForm = null,
}) {
  const { gates, isLoading, error, refresh, allHardGatesPassed } =
    useLaunchChecks(planId);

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

  if (isLoading) {
    return <p className="text-[12px] text-slate/60">Running launch checks…</p>;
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

  // Live readiness from the cohort_drafts row. Was previously read off
  // generated_ads, but that's a frozen snapshot from the last approve-
  // creatives bridge — editing an ad afterward left the gate stuck on
  // checked. Cohort state updates the second the user changes anything in
  // the Creatives tab.
  const creativesOk = !!creativesReady && creativesTotal > 0;
  const complianceOk = complianceRequired ? !!complianceAck : true;

  // Per-ad-set coverage — only meaningful with more than one ad set. A single
  // consolidated set is already covered by "Creatives ready", so the row would
  // just be a duplicate. With >1 set, each must carry at least one complete ad.
  const multiAdSet = (adSetCoverage?.total || 0) > 1;
  const adSetsCoveredOk = !multiAdSet || !!adSetCoverage?.allCovered;

  const localAllOk =
    allHardGatesPassed && creativesOk && adSetsCoveredOk && (!complianceRequired || complianceOk);

  const subtext = localAllOk
    ? "All clear. Ready to push to Meta."
    : "Finish these to push your plan to Meta.";

  return (
    <section>
      <div className="flex items-center justify-between mb-3">
        <div>
          <h3 className="text-[15px] font-semibold text-ink">Before you can launch</h3>
          <p className="text-[12px] text-slate/70 mt-0.5">{subtext}</p>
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
      <div className="space-y-2">
        {(gates || []).map((g) => {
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
            g.id === "pixel" || g.id === "meta_account"
              ? { onConnected: refresh, planId }
              : g.id === "lead_form"
                ? { onGoToForm }
                : g.id === "facebook_page"
                  ? { onConnected: refresh }
                  : null;
          return <Component key={g.id} gate={g} {...extraProps} />;
        })}
        {complianceRequired && (
          <GateRow
            title="Special category acknowledged"
            detail={
              complianceOk
                ? "You've confirmed you'll comply with Meta's policies for this industry."
                : "Your industry may fall under Meta's special ad categories. Acknowledge to continue."
            }
            ok={complianceOk}
            cta={
              !complianceOk && onComplianceAck
                ? { label: "I acknowledge", onClick: onComplianceAck }
                : null
            }
          />
        )}
        <GateRow
          title="Creatives ready"
          detail={
            creativesOk
              ? `${creativesCompleteCount} ad${creativesCompleteCount === 1 ? "" : "s"} ready to push.`
              : creativesTotal > 0
                ? `${creativesCompleteCount} of ${creativesTotal} ad${creativesTotal === 1 ? "" : "s"} complete. Finish the rest in the Creatives step.`
                : "No ads drafted yet. Build at least one creative before launching."
          }
          ok={creativesOk}
        />
        {multiAdSet && (
          <GateRow
            title="Every ad set has ads"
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
