/**
 * GET /api/campaigns/[id]/report/scope?window=last_30d
 *
 * Deterministic, window-scoped FACTS for the Report's window filter. Re-fetches
 * Meta at the requested window and runs the diagnosis only — NO LLM, NO DB write.
 * Returns facts in the health API's `signals` shape so the UI can re-scope the
 * numbers (funnel, KPIs, trend, breakdown) while the persisted all-time analysis
 * (verdict, findings, recommendations, notifications) stays canonical.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { spendGate } from "@/lib/billing/creditGate";
import { getMetaIntegration } from "@/lib/utils/getMetaIntegration";
import { createAdminClient } from "@/services/database/admin";
import { scopeCampaignFacts } from "@/services/analysis/onDemand/analyzeCampaign";

// Allowed Meta date_presets for the filter. Guarded so the param can't request
// an arbitrary/unsupported window.
const ALLOWED_WINDOWS = new Set(["maximum", "last_7d", "last_14d", "last_30d", "last_90d"]);

export async function GET(request, { params }) {
  // `supabase` is destructured for the gate — this route used the admin client
  // for its own reads and never needed the user's client before.
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Scoping a report reads the landing page (Firecrawl + vision). Ungated until now.
  const gate = await spendGate(user, supabase);
  if (gate) return gate;

  const { id: metaCampaignId } = await params;
  if (!metaCampaignId) {
    return NextResponse.json({ error: "Missing campaign id" }, { status: 400 });
  }

  const requested = new URL(request.url).searchParams.get("window") || "maximum";
  const window = ALLOWED_WINDOWS.has(requested) ? requested : "maximum";

  const { integration, error: metaErr } = await getMetaIntegration();
  if (metaErr || !integration) {
    return NextResponse.json({ error: metaErr || "Meta not connected" }, { status: 502 });
  }

  try {
    const adminClient = createAdminClient();
    const result = await scopeCampaignFacts({
      adminClient,
      userId: user.id,
      accessToken: integration.access_token,
      metaCampaignId,
      window,
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error("[campaigns/report/scope] failed:", err);
    return NextResponse.json({ error: err.message || "Could not scope report" }, { status: 500 });
  }
}
