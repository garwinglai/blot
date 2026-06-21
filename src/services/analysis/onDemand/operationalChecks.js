/**
 * On-demand analyzer — operational / critical checks (pure, no LLM, no I/O).
 *
 * These are the "is the campaign even working" facts that sit ABOVE performance
 * analysis: did Meta stop or reject it, did the budget run out, is conversion
 * tracking firing. They are hard validity checks (facts, not judgment), so they
 * run deterministically and are GUARANTEED to surface — the LLM narrates them
 * but can never drop a budget-stopped or pixel-not-firing alert.
 *
 * Returns { findings, signals }:
 *  - findings: [{ key, severity, title, detail }]  (severity: critical|warning|info)
 *  - signals:  string flags mirrored into the diagnosis for the synthesis prompt
 */

import { isTrackedObjective } from "./objectiveProfiles";

// Enough real traffic that zero conversions is suspicious, not just "too early".
const TRACKING_SUSPECT_MIN_CLICKS = 50;

// effective_status values that are an unexpected delivery block (vs an
// intentionally paused/finished campaign, which the retrospective framing covers).
const DELIVERY_BLOCKED = {
  DISAPPROVED: { severity: "critical", label: "Rejected by Meta" },
  WITH_ISSUES: { severity: "critical", label: "Has issues" },
  PENDING_REVIEW: { severity: "warning", label: "In review" },
  PENDING_BILLING_INFO: { severity: "warning", label: "Billing needed" },
  IN_PROCESS: { severity: "warning", label: "Processing" },
};

export function runOperationalChecks(fresh) {
  const findings = [];
  const signals = [];
  const detail = fresh.campaignDetail || {};
  // Evaluate on the same window the report diagnoses on (selected window, all-time
  // by default), falling back to the legacy pick for older callers.
  const window = fresh.current || (fresh.last7Days?.impressions ? fresh.last7Days : fresh.lifetime) || {};

  // 1. Meta flagged a delivery problem (rejected ad, policy, payment). Top signal.
  const issues = Array.isArray(detail.issuesInfo) ? detail.issuesInfo.filter(Boolean) : [];
  if (detail.hasIssues && issues.length) {
    findings.push({
      key: "meta_delivery_issue",
      severity: "critical",
      title: "Meta flagged a delivery problem",
      detail: `Meta reported: ${issues.slice(0, 3).join(" ")} This blocks the campaign from spending until it is resolved.`,
    });
    signals.push("delivery_issue");
  }

  // 2. Delivery is blocked by status (rejected / in review / billing), which is
  //    different from an intentionally paused or naturally finished campaign.
  const status = detail.effectiveStatus || null;
  const blocked = status ? DELIVERY_BLOCKED[status] : null;
  if (blocked && !signals.includes("delivery_issue")) {
    findings.push({
      key: "not_delivering",
      severity: blocked.severity,
      title: blocked.severity === "critical" ? "This campaign is not running" : "This campaign is not delivering yet",
      detail: `Status from Meta: ${blocked.label}. No new spend or results will come in until this clears.`,
    });
    signals.push("not_delivering");
  }

  // 3. Lifetime budget spent out → delivery stops.
  const lifetimeBudget = Number(detail.lifetimeBudget) || 0;
  const remaining = Number(detail.budgetRemaining);
  if (lifetimeBudget > 0 && Number.isFinite(remaining) && remaining <= lifetimeBudget * 0.02) {
    findings.push({
      key: "budget_exhausted",
      severity: "warning",
      title: "The budget is spent out",
      detail: "This campaign has used essentially all of its lifetime budget, so delivery stops here. Add budget to keep it running.",
    });
    signals.push("budget_exhausted");
  }

  // 4. Tracking suspect: real traffic, zero conversions AND zero mid-funnel
  //    events, on a conversion objective. Either nobody converted yet or the
  //    Meta pixel is not firing — flag it before judging performance.
  const clicks = window.clicks || 0;
  const conversions = window.conversions || 0;
  const f = window.funnel || {};
  // Any tracked downstream event proves the pixel/SDK is firing. Only when ALL
  // of them are zero on a tracked objective is broken tracking the likely cause.
  const midFunnel =
    (f.landing_page_views || 0) + (f.add_to_carts || 0) + (f.initiate_checkouts || 0) +
    (f.purchases || 0) + (f.leads || 0) + (f.installs || 0);
  if (isTrackedObjective(detail.objective) && clicks >= TRACKING_SUSPECT_MIN_CLICKS && conversions === 0 && midFunnel === 0) {
    findings.push({
      key: "tracking_suspect",
      severity: "warning",
      title: "No conversions are being recorded",
      detail: `This campaign has had ${clicks} clicks but zero recorded conversions or funnel events. Either no one has converted yet, or the conversion tracking (your Meta pixel) may not be firing. Worth checking the pixel before trusting these results.`,
    });
    signals.push("tracking_suspect");
  }

  return { findings, signals };
}

export const __test__ = { TRACKING_SUSPECT_MIN_CLICKS };
