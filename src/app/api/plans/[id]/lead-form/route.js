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
  setPlanLeadFormSpec, clearPlanLeadForm, pinPlanLeadForm, getPlanAdAccountId,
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
    const raw = await request.json().catch(() => ({}));
    const spec = normalizeSpec(raw);
    // Slice B: the creative-tab editor sends the ads to apply this form to.
    // Absent → legacy plan-level save (the launch review). Present → per-ad save.
    const adIndices = Array.isArray(raw.adIndices)
      ? raw.adIndices.filter((n) => Number.isInteger(n) && n >= 0)
      : null;
    const perAd = Array.isArray(adIndices) && adIndices.length > 0;

    const { user, integration, supabase, error, status } = await getMetaIntegration();
    if (error) return NextResponse.json({ error }, { status });

    const { data: plan } = await supabase
      .from("campaign_plans").select("plan_data").eq("id", planId).eq("user_id", user.id).maybeSingle();
    if (!plan?.plan_data) return NextResponse.json({ error: "Plan not found" }, { status: 404 });

    // Resolve the Meta integration for the ad account THIS plan runs on, so the
    // access token + Page match (multi-account users have one row per account).
    // Falls back to the default row for legacy plans that never pinned an account.
    const adAccountId = getPlanAdAccountId(plan.plan_data);
    let acctIntegration = integration;
    if (adAccountId) {
      const acct = await getMetaIntegration(adAccountId);
      if (!acct.error && acct.integration) acctIntegration = acct.integration;
    }
    // Plan-level path requires the plan to be an Instant Form. The per-ad path is
    // opened from a form ad in the editor, so a mixed plan (some website ad sets)
    // is fine — skip the plan-level gate there.
    if (!perAd && getPlanLeadDestination(plan.plan_data) !== "INSTANT_FORM") {
      return NextResponse.json({ error: "This plan isn't set to an Instant Form." }, { status: 400 });
    }

    // Nothing typed for privacy yet → save the draft spec so nothing's lost, no
    // Meta form created. The launch review / editor flags the missing policy.
    if (!spec.privacyPolicyUrl) {
      if (perAd) {
        await writeFormToCreatives(supabase, planId, user.id, adIndices, { id: null, name: null, spec });
      } else {
        const next = clearPlanLeadForm(setPlanLeadFormSpec(plan.plan_data, spec));
        await supabase.from("campaign_plans").update({ plan_data: next }).eq("id", planId).eq("user_id", user.id);
      }
      return NextResponse.json({ success: true, form: null, needsPrivacy: true, spec });
    }

    // They typed a policy link — tidy it (add https://, lowercase host) and
    // validate the domain + page before we ever call Meta. Malformed → save the
    // draft so their other edits aren't lost, and hand back a plain-language fix.
    const { url: privacyUrl, error: privacyError } = normalizePrivacyUrl(spec.privacyPolicyUrl);
    if (privacyError) {
      if (perAd) {
        await writeFormToCreatives(supabase, planId, user.id, adIndices, { id: null, name: null, spec });
      } else {
        const next = clearPlanLeadForm(setPlanLeadFormSpec(plan.plan_data, spec));
        await supabase.from("campaign_plans").update({ plan_data: next }).eq("id", planId).eq("user_id", user.id);
      }
      return NextResponse.json({ error: privacyError, needsPrivacy: true }, { status: 400 });
    }
    const finalSpec = { ...spec, privacyPolicyUrl: privacyUrl };
    const campaignName = plan.plan_data.campaign_name || plan.plan_data.product?.name || "Leads";

    // Create the Meta form once. Per-ad: don't touch the plan default here (we
    // manage it below); plan-level: pin as the campaign default.
    const { form, error: formError, rawError } = await createAndPinLeadForm({
      supabase, userId: user.id, metaAccessToken: acctIntegration.access_token, adAccountId, planId,
      spec: { name: `${campaignName} — Instant Form`, ...finalSpec },
      pin: perAd ? "none" : "plan",
    });
    if (formError) return NextResponse.json({ error: formError, metaError: rawError || null }, { status: 502 });

    if (perAd) {
      // Attach the form to the chosen ads. Also make it the campaign default when
      // there isn't one yet, so form ad sets whose ads have no per-ad form still
      // have a fallback (and don't fail the launch check).
      await writeFormToCreatives(supabase, planId, user.id, adIndices, { id: form.id, name: form.name, spec: finalSpec });
      if (!getPlanLeadFormId(plan.plan_data)) {
        const next = setPlanLeadFormSpec(pinPlanLeadForm(plan.plan_data, { id: form.id, name: form.name }), finalSpec);
        await supabase.from("campaign_plans").update({ plan_data: next }).eq("id", planId).eq("user_id", user.id);
      }
    }

    return NextResponse.json({ success: true, form, needsPrivacy: false, spec: finalSpec, appliedTo: perAd ? adIndices : "campaign" });
  } catch (err) {
    console.error("[plans/lead-form] error:", err);
    return NextResponse.json({ error: "Failed to save the lead form." }, { status: 500 });
  }
}

/**
 * Write the form (id/name/spec) onto the selected cohort-draft creatives, so
 * the bridge carries lead_form_id → generated_ads.metadata and push puts it on
 * exactly those ads' CTA. Best-effort — a missing draft just means no per-ad rows
 * to stamp yet. lead_form_* live on the creative JSONB (not ROW_KEYS, so they
 * don't affect readiness gating).
 */
async function writeFormToCreatives(supabase, planId, userId, adIndices, { id, name, spec }) {
  const { data: draft } = await supabase
    .from("creative_cohort_drafts")
    .select("id, creatives")
    .eq("plan_id", planId).eq("user_id", userId).maybeSingle();
  if (!draft?.creatives?.length) return;
  const idxSet = new Set(adIndices);
  const nextCreatives = draft.creatives.map((c) =>
    idxSet.has(c?.ad_index)
      ? { ...c, lead_form_id: id, lead_form_name: name, lead_form_spec: spec }
      : c,
  );
  await supabase.from("creative_cohort_drafts").update({ creatives: nextCreatives }).eq("id", draft.id);
}
