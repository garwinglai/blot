/**
 * POST /api/campaigns/draft — start a HAND-BUILT campaign.
 *
 * The rows it creates are the same pair a Blot-authored plan has always been
 * (see createCampaignDraft), so a manual draft flows through one draft list,
 * one builder, and one push.
 *
 * ⚠️ THE BLOT PATH DOES NOT COME THROUGH HERE, AND MUST NOT. Blot creates the
 * campaign itself when its plan is ready (proposePlanDocument), and that tool
 * refuses to build when a draft already exists in the conversation — so
 * pre-creating an empty row for it would either produce two campaigns or make
 * Blot hand back the empty one instead of building. Choosing "Blot builds it"
 * hands Blot the product and starts the chat; nothing is written until there is
 * a plan worth writing.
 *
 * Body: { product_id?, brand_name?, objective? }
 * Returns: { campaign_id, plan_id }
 *
 * The objective is normally ABSENT and that is deliberate: it is chosen on the
 * campaign page, where the owner can ask Blot about it (ObjectiveSetupCard).
 * The draft exists from this call onward so it survives them walking away.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createCampaignDraft } from "@/lib/ads/plan/createCampaignDraft";
import { seedManualPlan } from "@/lib/ads/plan/seedManualPlan";
import { OBJECTIVE_OPTIONS } from "@/lib/ads/plan/objectiveOptions";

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

    // ⚠️ VALIDATED AGAINST THE SAME LIST THE PICKER OFFERS. App promotion is not
    // on it, and the push rejects it — accepting one here would walk someone
    // through building a whole campaign that can never launch. An ABSENT
    // objective is fine (the normal case): the page asks for it, and
    // completeness reports it missing until it is answered.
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

    return NextResponse.json({ campaign_id: result.campaignId, plan_id: result.planId });
  } catch (err) {
    console.error("[campaigns/draft]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
