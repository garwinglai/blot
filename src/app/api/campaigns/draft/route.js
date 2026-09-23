/**
 * POST /api/campaigns/draft — start a HAND-BUILT campaign.
 *
 * The rows it creates are the same pair a Blot-authored plan has (see
 * createCampaignDraft), so a manual draft flows through one draft list, one
 * builder, and one push.
 *
 * ⚠️ The Blot path must not come through here. Blot creates the campaign itself
 * when its plan is ready (proposePlanDocument), and that tool refuses to build
 * when a draft already exists in the conversation, so pre-creating an empty row
 * would produce two campaigns or make Blot hand back the empty one.
 *
 * Body: { product_id?, brand_name?, objective?, timeZone? }
 * Returns: { campaign_id, plan_id }
 *
 * The objective is normally ABSENT and that is deliberate: it is chosen on the
 * campaign page, where the owner can ask Blot about it (CampaignDetailsSection).
 * The draft exists from this call onward so it survives them walking away.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createCampaignDraft } from "@/lib/ads/plan/createCampaignDraft";
import { seedManualPlan } from "@/lib/ads/plan/seedManualPlan";
import { OBJECTIVE_OPTIONS } from "@/lib/ads/plan/objectiveOptions";
import { createDefaultAgent } from "@/services/scheduler/createDefaultAgent";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_OBJECTIVES = new Set(OBJECTIVE_OPTIONS.map((o) => o.key));

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const objective = body?.objective || null;
    const productId = typeof body?.product_id === "string" && UUID_RE.test(body.product_id)
      ? body.product_id
      : null;

    // ⚠️ Validated against the same list the picker offers. The push rejects
    // anything else (app promotion, say), so accepting it here would build a
    // campaign that can never launch. An absent objective is the normal case.
    if (objective && !VALID_OBJECTIVES.has(objective)) {
      return NextResponse.json({ error: "That campaign objective isn't supported" }, { status: 400 });
    }

    // Read the product server-side rather than trusting the client's copy — its
    // price and margin become the plan's economics, and those decide break-even.
    let product = null;
    if (productId) {
      const { data } = await supabase
        .from("products")
        .select("id, title, price_cents, aov_cents, margin_percent, product_url")
        .eq("user_id", user.id)
        .eq("id", productId)
        .maybeSingle();
      if (data) product = { ...data, dbId: data.id };
    }

    const planData = seedManualPlan({
      objective,
      product,
      brandName: typeof body?.brand_name === "string" ? body.brand_name : null,
    });

    const result = await createCampaignDraft({
      supabase,
      userId: user.id,
      name: planData.campaign_name,
      planData,
      productId,
    });

    if (result.error) {
      console.error("[campaigns/draft]", result.error);
      return NextResponse.json({ error: result.error }, { status: 500 });
    }

    // A hand-built draft gets the same morning agent a Blot-built one does. Without this the
    // plan footer would carry an Auto-agent on some drafts and not others, which reads as a
    // bug rather than a difference — and the owner who built it themselves is no less owed
    // the daily read. Paused until the campaign is live; it swallows its own failures.
    await createDefaultAgent({
      supabase,
      userId: user.id,
      campaignEntityId: result.campaignId,
      timezone: typeof body?.timeZone === "string" ? body.timeZone : null,
    });

    return NextResponse.json({ campaign_id: result.campaignId, plan_id: result.planId });
  } catch (err) {
    console.error("[campaigns/draft]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
