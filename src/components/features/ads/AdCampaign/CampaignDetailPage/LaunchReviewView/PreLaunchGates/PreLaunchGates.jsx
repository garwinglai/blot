"use client";

import { useLaunchChecks } from "@/hooks/launch/useLaunchChecks";
import MetaAccountGate from "./MetaAccountGate";
import FacebookPageGate from "./FacebookPageGate";
import FundingSourceGate from "./FundingSourceGate";
import PlacementCoverageWarning from "./PlacementCoverageWarning";
import ComplianceRecapWarning from "./ComplianceRecapWarning";

/**
 * Orchestrator: reads checks via useLaunchChecks, renders each gate
 * via the matching component. Surfaces refresh + a hint about which
 * launch button state will result.
 *
 * The launch-disable wiring lives on WizardFooter — this component
 * just SHOWS the state; the footer reads useLaunchChecks(planId) too.
 */

const COMPONENT_BY_ID = {
  meta_account: MetaAccountGate,
  facebook_page: FacebookPageGate,
  funding_source: FundingSourceGate,
  placement_coverage: PlacementCoverageWarning,
  compliance_recap: ComplianceRecapWarning,
};

export default function PreLaunchGates({ planId }) {
  const { gates, isLoading, error, refresh, allHardGatesPassed, hasSoftWarnings } =
    useLaunchChecks(planId);

  if (isLoading) {
    return <p className="text-[12px] text-slate/60">Running launch checks…</p>;
  }
  if (error) {
    return (
      <div className="text-[12px] text-apricot">
        Launch checks failed: {error.message}{" "}
        <button type="button" onClick={refresh} className="text-plum hover:underline ml-1">
          Retry
        </button>
      </div>
    );
  }
  if (!gates || gates.length === 0) return null;

  return (
    <section>
      <div className="flex items-center justify-between mb-3">
        <div>
          <h3 className="text-[15px] font-semibold text-ink">Pre-launch checks</h3>
          <p className="text-[12px] text-slate/70 mt-0.5">
            {allHardGatesPassed
              ? hasSoftWarnings
                ? "All required checks passed. Soft warnings below — review before launching."
                : "All clear. Ready to push to Meta."
              : "Address blocking checks before launching."}
          </p>
        </div>
        <button
          type="button"
          onClick={refresh}
          className="text-[11px] text-slate hover:text-ink"
          aria-label="Refresh checks"
        >
          Refresh
        </button>
      </div>
      <div className="space-y-2">
        {gates.map((g) => {
          const Component = COMPONENT_BY_ID[g.id];
          if (!Component) return null;
          return <Component key={g.id} gate={g} />;
        })}
      </div>
    </section>
  );
}
