/**
 * GET /api/launch-checks/:planId
 *
 * Aggregates every pre-launch gate + warning into one response so the
 * LaunchReviewView can render the full panel from a single fetch.
 *
 * Response shape:
 * {
 *   gates: [
 *     { id, ok, severity, title, detail, cta: { label, href }, meta? },
 *     ...
 *   ],
 *   allHardGatesPassed: boolean,        // every severity:'hard' has ok:true
 *   hasSoftWarnings:    boolean,        // any severity:'soft' with ok:false
 *   generated_at: ISO timestamp
 * }
 *
 * Auth: user-scoped via getAuthUser. Plan ownership verified explicitly
 * (RLS would also catch this; explicit check returns cleaner 404).
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { getIndustryByLabel } from "@/playbooks/industriesMeta";
import {
  checkMetaAccountConnected,
  checkFacebookPageSelected,
  checkFundingSource,
  computePlacementCoverage,
  buildPlacementCoverageGate,
  buildComplianceRecap,
} from "@/services/meta/checks";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { planId } = await params;
    if (!planId || !UUID_PATTERN.test(planId)) {
      return NextResponse.json({ error: "Invalid plan id" }, { status: 400 });
    }

    // ── Plan + ownership
    const { data: plan, error: planErr } = await supabase
      .from("campaign_plans")
      .select("id, user_id, plan_data")
      .eq("id", planId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (planErr) {
      console.error("[launch-checks] plan fetch:", planErr.message);
      return NextResponse.json({ error: planErr.message }, { status: 500 });
    }
    if (!plan) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }

    // ── Integration row (Meta account)
    const { data: integration } = await supabase
      .from("user_integrations")
      .select("*")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .eq("is_active", true)
      .maybeSingle();

    // ── Brand kit (for industry + compliance recap)
    const { data: brandKit } = await supabase
      .from("branding")
      .select("business_id")
      .limit(1)
      .maybeSingle();
    let industryLabel = null;
    if (brandKit?.business_id) {
      const { data: business } = await supabase
        .from("business_profiles")
        .select("industry")
        .eq("id", brandKit.business_id)
        .maybeSingle();
      industryLabel = business?.industry || null;
    }
    const industryId = getIndustryByLabel(industryLabel)?.id || null;

    // ── Cohort draft + assets (for placement coverage)
    const { data: cohortDraft } = await supabase
      .from("creative_cohort_drafts")
      .select("creatives")
      .eq("plan_id", planId)
      .eq("user_id", user.id)
      .maybeSingle();

    const { data: assets } = await supabase
      .from("assets")
      .select("id, asset_category, file_name, resolution_score")
      .eq("user_id", user.id);

    // ── Run all checks (3 sync + 1 async + 2 derived)
    const metaAccount = checkMetaAccountConnected(integration);
    const fbPage = checkFacebookPageSelected(integration);

    // Funding source — only call Meta if the prior gates passed (no
    // point burning an API call when no account is selected).
    let fundingSource;
    if (metaAccount.ok && integration?.access_token && integration?.ad_account_id) {
      fundingSource = await checkFundingSource({ integration });
    } else {
      fundingSource = {
        id: "funding_source",
        ok: false,
        severity: "hard",
        title: "Funding source configured",
        detail: "Connect Meta first so billing can be verified.",
        cta: { label: "Connect Meta", href: "/settings?tab=integrations" },
      };
    }

    const coverage = computePlacementCoverage({
      creatives: cohortDraft?.creatives || [],
      assets: assets || [],
    });
    const placementGate = buildPlacementCoverageGate(coverage);

    const complianceRecap = buildComplianceRecap({ industryId });

    const gates = [metaAccount, fbPage, fundingSource, placementGate, complianceRecap];
    const hardGates = gates.filter((g) => g.severity === "hard");
    const softGates = gates.filter((g) => g.severity === "soft");

    return NextResponse.json({
      gates,
      allHardGatesPassed: hardGates.every((g) => g.ok),
      hasSoftWarnings: softGates.some((g) => !g.ok),
      generated_at: new Date().toISOString(),
    });
  } catch (err) {
    console.error("[launch-checks] error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to compute launch checks" },
      { status: 500 },
    );
  }
}
