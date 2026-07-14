/**
 * Save the Instant Form for a plan (creative-tab editor)
 * POST /api/plans/[id]/lead-form  { privacyPolicyUrl?, standardFields?, customQuestions?, headline?, thankYouTitle?, thankYouBody?, websiteUrl?, adIndices? }
 * GET  /api/plans/[id]/lead-form  → { spec, formId }
 *
 * Save ONLY persists the form spec into the plan's fact sheet (plan_data +
 * per-ad cohort creatives). It does NOT touch Meta — the plan is a spec, and the
 * real Meta form is created at PUSH time alongside the campaign, ad sets, and
 * ads (where every other Meta write happens). So configuring a form never makes
 * a live Meta call: no permission round-trip, no error while you're just editing.
 * Meta MANDATES a privacy-policy URL to create the form; without one we still
 * save the draft and the launch review flags the missing policy.
 */

import { NextResponse } from "next/server";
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
    const raw = await request.json().catch(() => ({}));
    const spec = normalizeSpec(raw);
    // Slice B: the creative-tab editor sends the ads to apply this form to.
    // Absent → legacy plan-level save (the launch review). Present → per-ad save.
    const adIndices = Array.isArray(raw.adIndices)
      ? raw.adIndices.filter((n) => Number.isInteger(n) && n >= 0)
      : null;
    const perAd = Array.isArray(adIndices) && adIndices.length > 0;

    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { data: plan } = await supabase
      .from("campaign_plans").select("plan_data").eq("id", planId).eq("user_id", user.id).maybeSingle();
    if (!plan?.plan_data) return NextResponse.json({ error: "Plan not found" }, { status: 404 });

    // Plan-level path requires the plan to be an Instant Form. The per-ad path is
    // opened from a form ad in the editor, so a mixed plan (some website ad sets)
    // is fine — skip the plan-level gate there.
    if (!perAd && getPlanLeadDestination(plan.plan_data) !== "INSTANT_FORM") {
      return NextResponse.json({ error: "This plan isn't set to an Instant Form." }, { status: 400 });
    }

    // Tidy the privacy link if one was typed (add https://, lowercase host). A
    // malformed link isn't a hard error anymore — save never blocks. We keep the
    // best usable value and flag `needsPrivacy` so the editor + launch review
    // nudge the user to finish it before push. Meta only sees it at push time.
    const { url: privacyUrl } = normalizePrivacyUrl(spec.privacyPolicyUrl);
    const finalSpec = { ...spec, privacyPolicyUrl: privacyUrl || spec.privacyPolicyUrl || "" };
    const needsPrivacy = !privacyUrl;

    // Persist the spec into the fact sheet. NO Meta call — the form is created at
    // push time. lead_form_id stays null (push fills it from the spec).
    if (perAd) {
      await writeSpecToCreatives(supabase, planId, user.id, adIndices, finalSpec);
      // Seed the campaign default spec if there isn't one yet, so form ad sets
      // whose ads have no per-ad override still resolve a form at push.
      if (!getPlanLeadFormSpec(plan.plan_data)) {
        const next = clearPlanLeadForm(setPlanLeadFormSpec(plan.plan_data, finalSpec));
        await supabase.from("campaign_plans").update({ plan_data: next }).eq("id", planId).eq("user_id", user.id);
      }
    } else {
      const next = clearPlanLeadForm(setPlanLeadFormSpec(plan.plan_data, finalSpec));
      await supabase.from("campaign_plans").update({ plan_data: next }).eq("id", planId).eq("user_id", user.id);
    }

    return NextResponse.json({
      success: true, needsPrivacy, spec: finalSpec, appliedTo: perAd ? adIndices : "campaign",
    });
  } catch (err) {
    console.error("[plans/lead-form] error:", err);
    return NextResponse.json({ error: "Failed to save the lead form." }, { status: 500 });
  }
}

/**
 * Write the form SPEC onto the selected cohort-draft creatives, so the bridge
 * carries lead_form_spec → generated_ads.metadata and push creates + attaches
 * exactly those ads' form. Clears any stale lead_form_id (forms are made at push
 * now). Best-effort — a missing draft just means no per-ad rows to stamp yet.
 * lead_form_* live on the creative JSONB (not ROW_KEYS, so they don't gate readiness).
 */
async function writeSpecToCreatives(supabase, planId, userId, adIndices, spec) {
  const { data: draft } = await supabase
    .from("creative_cohort_drafts")
    .select("id, creatives")
    .eq("plan_id", planId).eq("user_id", userId).maybeSingle();
  if (!draft?.creatives?.length) return;
  const idxSet = new Set(adIndices);
  const nextCreatives = draft.creatives.map((c) =>
    idxSet.has(c?.ad_index)
      ? { ...c, lead_form_spec: spec, lead_form_id: null, lead_form_name: null }
      : c,
  );
  await supabase.from("creative_cohort_drafts").update({ creatives: nextCreatives }).eq("id", draft.id);
}
