/**
 * v5 Phase F — Prophylactic D1-D4 prefetch.
 *
 * Master §17: "D1-D4 prophylactically when funnel-failure trigger fires
 * (so user sees deterministic root cause immediately)."
 *
 * Architecture: branches stay pure (sync). Orchestrator pre-resolves
 * diagnostics for stages that look bad (warn/critical severity), passes
 * resolved values into the analyzer via the services payload. Branches
 * read services as opaque data, never call them.
 *
 * Cost gates:
 *   - Only fires for stages where severity ∈ {warn, critical}
 *   - Each diagnostic has its own gating (PSI skips on missing key,
 *     inventoryCheck skips when Shopify not connected, etc.)
 *   - 24h cache via diagnosticCache makes re-runs cheap
 *
 * Source: BLOT-V5-ARCHITECTURE.md §17 | confidence: HIGH.
 */

import * as pixelHealthDerived from "@/services/diagnostics/pixelHealthDerived";
import * as urlAvailability from "@/services/diagnostics/urlAvailability";
import * as pageSpeed from "@/services/diagnostics/pageSpeed";
import * as mobileDesktopSplit from "@/services/diagnostics/mobileDesktopSplit";
import * as pdpAvailability from "@/services/diagnostics/pdpAvailability";
import * as checkoutAvailability from "@/services/diagnostics/checkoutAvailability";
import * as inventoryCheck from "@/services/diagnostics/inventoryCheck";
import { computeFunnelStates } from "./computeFunnelStates";
import { dispatchUnmeasured } from "./dispatchUnmeasured";
import { stagesForCreativeMix, legacyStageBandsFromExpectedBands } from "@/lib/ads/plan/v5/funnelTaxonomy.constants";
import { getPlanLandingUrl } from "@/lib/ads/plan/planAccessors";

function isBad(stageState) {
  return stageState && ["warn", "critical"].includes(stageState.severity);
}

function getStage(states, stageName) {
  return (states || []).find((s) => s.stage === stageName);
}

export async function prefetchDiagnostics({
  adminClient, userId, campaignId, plan, observed, pixelHealth,
} = {}) {
  const services = {};
  const lpUrl = getPlanLandingUrl(plan?.plan_data);
  const productHandle = plan?.plan_data?.product_focus?.handle || null;
  const sinceDate = observed?.window?.start_date || null;

  // Derive funnel states ourselves so the orchestrator can decide which
  // stacks to fire without waiting for the analyzer to also compute them.
  // The analyzer will recompute (pure + cheap), so no shared state needed.
  // Path C: plan writes `expected_bands` (unified shape); convert to legacy
  // stage shape for computeFunnelStates.
  const bands = legacyStageBandsFromExpectedBands(plan?.plan_data?.hypothesis?.expected_bands || []);
  const creativeMix = plan?.plan_data?.test_structure?.creative_mix || "mixed";
  const stages = stagesForCreativeMix(creativeMix);
  const measuredMap = dispatchUnmeasured({
    stages, pixelHealth, shopifyConnected: !!plan?.plan_data?._shopifyConnected,
  });
  const { campaign_funnel_states: funnelStates } = computeFunnelStates({
    bands,
    observedCampaign: observed?.rates || {},
    adSetSlices: observed?.adSetSlices || [],
    adSlices: observed?.adSlices || [],
    measuredMap,
  });

  // ── lp_failure stack (D1-D4) ──
  if (isBad(getStage(funnelStates, "lpv"))) {
    services.pixelHealth = pixelHealthDerived.evaluate({
      landingPageViews: observed?.aggregates?.landing_page_views ?? observed?.aggregates?.lpv ?? 0,
      outboundClicks: observed?.aggregates?.outbound_clicks ?? observed?.aggregates?.clicks ?? 0,
    });
    services.urlAvailability = await urlAvailability.check(lpUrl);
    services.pageSpeed = await pageSpeed.check(lpUrl);
    services.mobileDesktopSplit = await mobileDesktopSplit.check({
      adminClient, userId, campaignId, sinceDate,
    });
  }

  // ── atc_failure stack (PDP + inventory) ──
  if (isBad(getStage(funnelStates, "atc"))) {
    services.pdpAvailability = await pdpAvailability.check(lpUrl);
    services.inventoryCheck = await inventoryCheck.check({
      adminClient, userId, productHandle,
    });
  }

  // ── checkout_friction stack ──
  if (isBad(getStage(funnelStates, "purchase"))) {
    const checkoutUrl = plan?.plan_data?.product_focus?.checkout_url || null;
    services.checkoutAvailability = await checkoutAvailability.check(checkoutUrl);
  }

  return services;
}
