/**
 * Complete + create the Instant Form for a plan
 * POST /api/plans/[id]/lead-form  { privacyPolicyUrl, standardFields? }
 *
 * The launch-review "Complete your lead form" gate posts here. Meta mandates a
 * privacy-policy URL to create a lead form, so the form is created HERE (with
 * the user's URL) rather than prefilled at build. Creates + pins the form onto
 * the plan; the gate then flips green and the launch button unlocks.
 */

import { NextResponse } from "next/server";
import { getMetaIntegration } from "@/lib/utils/getMetaIntegration";
import { createAndPinLeadForm } from "@/lib/ads/leadForm/createAndPinLeadForm";
import { getPlanLeadDestination } from "@/lib/ads/plan/planAccessors";

export async function POST(request, { params }) {
  try {
    const { id: planId } = await params;
    const { privacyPolicyUrl, standardFields } = await request.json().catch(() => ({}));
    if (!privacyPolicyUrl || !/^https?:\/\/.+/i.test(privacyPolicyUrl.trim())) {
      return NextResponse.json(
        { error: "A valid privacy policy URL is required (Meta mandates one)." },
        { status: 400 },
      );
    }

    const { user, integration, supabase, error, status } = await getMetaIntegration();
    if (error) return NextResponse.json({ error }, { status });

    // Ownership + shape: only complete a form for a plan that actually runs the
    // Instant Form path.
    const { data: plan } = await supabase
      .from("campaign_plans")
      .select("plan_data")
      .eq("id", planId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!plan?.plan_data) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }
    if (getPlanLeadDestination(plan.plan_data) !== "INSTANT_FORM") {
      return NextResponse.json({ error: "This plan isn't set to an Instant Form." }, { status: 400 });
    }

    const campaignName = plan.plan_data.campaign_name || plan.plan_data.product?.name || "Leads";
    const { form, error: formError } = await createAndPinLeadForm({
      supabase,
      userId: user.id,
      metaAccessToken: integration.access_token,
      planId,
      spec: {
        name: `${campaignName} — Instant Form`,
        privacyPolicyUrl: privacyPolicyUrl.trim(),
        standardFields: Array.isArray(standardFields) && standardFields.length ? standardFields : ["full_name", "email"],
      },
    });
    if (formError) return NextResponse.json({ error: formError }, { status: 502 });

    return NextResponse.json({ success: true, form });
  } catch (err) {
    console.error("[plans/lead-form] error:", err);
    return NextResponse.json({ error: "Failed to create the lead form." }, { status: 500 });
  }
}
