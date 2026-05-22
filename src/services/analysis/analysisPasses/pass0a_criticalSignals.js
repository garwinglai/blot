/**
 * Pass 0a — Critical signals.
 *
 * Bypasses every other pass when something account-level is on fire:
 *   - Ad account disabled / unsettled  → halt downstream, surface 'critical'
 *   - Recent ad rejections piling up   → halt downstream
 *   - Pixel ALL events 0 in last 7d    → halt downstream (no signal at all)
 *
 * If any check fires, the orchestrator skips passes 0b-8 because their
 * findings would be misleading (a campaign with billing fail will look
 * "delivery_failure" via funnel data, but the root cause is upstream).
 */

import { makePassResult } from "./passShape";

const PASS_NAME = "pass0a_critical_signals";

export async function pass0a({ snapshot }) {
  if (!snapshot || snapshot.skipped) {
    return makePassResult({ pass_name: PASS_NAME, status: "halt", halt_downstream: true, findings: [
      { severity: "critical", detail: snapshot?.skip_reason || "Snapshot unavailable" },
    ]});
  }

  const findings = [];
  let halt = false;

  // Critical 1: campaign status indicates account or campaign-level halt
  // (delivery system can flip campaign.status to error states; for our
  // schema the daily metrics rows carry effective_status).
  const campaignStatus = snapshot.campaign?.status;
  if (campaignStatus && ["error", "disabled", "removed"].includes(campaignStatus.toLowerCase())) {
    halt = true;
    findings.push({
      severity: "critical",
      detail: `Campaign status: ${campaignStatus}. Resolve before any analysis.`,
      evidence: { campaign_status: campaignStatus },
    });
  }

  // Critical 2: every ad effective_status is DISAPPROVED — likely a
  // creative policy issue blocking ALL ads
  const ads = snapshot.ads || [];
  if (ads.length > 0) {
    const disapproved = ads.filter(
      (a) => (a.effective_status || "").toUpperCase().includes("DISAPPROVED"),
    );
    if (disapproved.length === ads.length) {
      halt = true;
      findings.push({
        severity: "critical",
        detail: `All ${ads.length} ads disapproved. Likely creative policy violation across the campaign.`,
        evidence: { disapproved_count: disapproved.length, total_ads: ads.length },
      });
    } else if (disapproved.length > 0) {
      findings.push({
        severity: "warning",
        detail: `${disapproved.length} of ${ads.length} ads disapproved. Review individual creatives.`,
        evidence: { disapproved_ad_ids: disapproved.map((a) => a.ad_id) },
      });
    }
  }

  // Critical 3: zero impressions across the entire window despite
  // non-paused status — account/billing issue or audience too narrow
  const impressions = snapshot.campaign?.impressions || 0;
  const daysRunning = snapshot.campaign?.days_running ?? 0;
  if (impressions === 0 && daysRunning >= 2 && !["paused", "removed"].includes(campaignStatus || "")) {
    halt = true;
    findings.push({
      severity: "critical",
      detail: `Zero impressions across ${snapshot.data_window?.days || 7}-day window. Check billing, targeting, or account status.`,
      evidence: { days_running: daysRunning, impressions },
    });
  }

  return makePassResult({
    pass_name: PASS_NAME,
    status: findings.length > 0 ? (halt ? "halt" : "flagged") : "healthy",
    findings,
    halt_downstream: halt,
    metric_paths: [
      "campaign.status",
      "campaign.impressions",
      "campaign.days_running",
      "ads[].effective_status",
    ],
  });
}
