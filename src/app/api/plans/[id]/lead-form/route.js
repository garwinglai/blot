/**
 * Save the Instant Form for a plan (creative-tab editor)
 * POST /api/plans/[id]/lead-form  { privacyPolicyUrl?, standardFields?, customQuestions?, headline?, thankYouTitle?, thankYouBody?, websiteUrl? }
 * GET  /api/plans/[id]/lead-form  → { spec, formId }
 *
 * The form is configured in the creative tab's Destination editor. The spec is
 * always persisted (draft-friendly). Meta MANDATES a privacy-policy URL to
 * CREATE a lead form, so the actual Meta form is created only once the spec has
 * a valid privacy URL — until then it's a draft and the launch review flags the
 * missing privacy policy. Editing an existing form creates a fresh Meta form and
 * re-pins it (Meta forms aren't editable once created).
 */

import { NextResponse } from "next/server";
import { getMetaIntegration } from "@/lib/utils/getMetaIntegration";
import { createAndPinLeadForm } from "@/lib/ads/leadForm/createAndPinLeadForm";
import { normalizePrivacyUrl } from "@/lib/ads/leadForm/normalizePrivacyUrl";
import {
  getPlanLeadDestination, getPlanLeadFormSpec, getPlanLeadFormId,
  setPlanLeadFormSpec, clearPlanLeadForm,
} from "@/lib/ads/plan/planAccessors";
import { getAuthUser } from "@/lib/utils/withAuth";

const VALID_FIELDS = new Set(["full_name", "first_name", "last_name", "email", "phone", "city", "company_name", "job_title"]);

function normalizeSpec(raw = {}) {
  const fields = Array.isArray(raw.standardFields)
    ? raw.standardFields.filter((f) => VALID_FIELDS.has(f))
    : [];
  const questions = Array.isArray(raw.customQuestions)
    ? raw.customQuestions
        .filter((q) => q && typeof q.label === "string" && q.label.trim())
        .map((q) => ({
          label: q.label.trim(),
          ...(Array.isArray(q.options) && q.options.length
            ? { options: q.options.map((o) => String(o).trim()).filter(Boolean) }
            : {}),
        }))
    : [];
  return {
    // Keep the raw trimmed string here (not null) so the POST handler can tell
    // "left blank" (→ draft) apart from "typed something malformed" (→ fix it).
    privacyPolicyUrl: (raw.privacyPolicyUrl || "").trim(),
    standardFields: fields.length ? fields : ["full_name", "email"],
    customQuestions: questions,
    headline: (raw.headline || "").trim() || null,
    thankYouTitle: (raw.thankYouTitle || "").trim() || null,
    thankYouBody: (raw.thankYouBody || "").trim() || null,
    websiteUrl: (raw.websiteUrl || "").trim() || null,
  };
}

export async function GET(_request, { params }) {
  const { id: planId } = await params;
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { data: plan } = await supabase
    .from("campaign_plans").select("plan_data").eq("id", planId).eq("user_id", user.id).maybeSingle();
  if (!plan?.plan_data) return NextResponse.json({ error: "Plan not found" }, { status: 404 });
  return NextResponse.json({ spec: getPlanLeadFormSpec(plan.plan_data), formId: getPlanLeadFormId(plan.plan_data) });
}

export async function POST(request, { params }) {
  try {
    const { id: planId } = await params;
    const spec = normalizeSpec(await request.json().catch(() => ({})));

    const { user, integration, supabase, error, status } = await getMetaIntegration();
    if (error) return NextResponse.json({ error }, { status });

    const { data: plan } = await supabase
      .from("campaign_plans").select("plan_data").eq("id", planId).eq("user_id", user.id).maybeSingle();
    if (!plan?.plan_data) return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    if (getPlanLeadDestination(plan.plan_data) !== "INSTANT_FORM") {
      return NextResponse.json({ error: "This plan isn't set to an Instant Form." }, { status: 400 });
    }

    // Nothing typed for privacy yet → save the draft spec, clear any created
    // form. The launch review points the user back here to add the policy.
    if (!spec.privacyPolicyUrl) {
      const next = clearPlanLeadForm(setPlanLeadFormSpec(plan.plan_data, spec));
      await supabase.from("campaign_plans").update({ plan_data: next }).eq("id", planId).eq("user_id", user.id);
      return NextResponse.json({ success: true, form: null, needsPrivacy: true, spec });
    }

    // They typed a policy link — tidy it (add https://, lowercase host) and
    // validate the domain + page before we ever call Meta. Malformed → save the
    // draft so their other edits aren't lost, and hand back a plain-language fix.
    const { url: privacyUrl, error: privacyError } = normalizePrivacyUrl(spec.privacyPolicyUrl);
    if (privacyError) {
      const next = clearPlanLeadForm(setPlanLeadFormSpec(plan.plan_data, spec));
      await supabase.from("campaign_plans").update({ plan_data: next }).eq("id", planId).eq("user_id", user.id);
      return NextResponse.json({ error: privacyError, needsPrivacy: true }, { status: 400 });
    }
    const finalSpec = { ...spec, privacyPolicyUrl: privacyUrl };

    // Complete → create the Meta form (name + email + questions) and pin + store.
    const campaignName = plan.plan_data.campaign_name || plan.plan_data.product?.name || "Leads";
    const { form, error: formError } = await createAndPinLeadForm({
      supabase, userId: user.id, metaAccessToken: integration.access_token, planId,
      spec: { name: `${campaignName} — Instant Form`, ...finalSpec },
    });
    if (formError) return NextResponse.json({ error: formError }, { status: 502 });

    return NextResponse.json({ success: true, form, needsPrivacy: false, spec: finalSpec });
  } catch (err) {
    console.error("[plans/lead-form] error:", err);
    return NextResponse.json({ error: "Failed to save the lead form." }, { status: 500 });
  }
}
