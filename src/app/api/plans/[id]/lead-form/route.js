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
import { loadDraftRow } from "@/lib/ads/cohortDraft/draftStore";
import { saveCreatives } from "@/lib/ads/cohortDraft/draftSave";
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
    description: (raw.description || "").trim() || null,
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
    // The creative-tab editor sends the ads to apply the changes to.
    // Absent → plan-level save. Present → per-ad save.
    const adIndices = Array.isArray(raw.adIndices)
      ? raw.adIndices.filter((n) => Number.isInteger(n) && n >= 0)
      : null;
    const perAd = Array.isArray(adIndices) && adIndices.length > 0;
    // The editor sends ONLY the fields changed this session (`changes`). We merge
    // them onto each picked ad's own form, so each ad keeps its untouched fields.
    // A full spec sent at the top level is treated as the changes.
    const changesRaw = raw.changes && typeof raw.changes === "object" ? raw.changes : (perAd ? raw : null);

    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { data: plan } = await supabase
      .from("campaign_plans").select("plan_data").eq("id", planId).eq("user_id", user.id).maybeSingle();
    if (!plan?.plan_data) return NextResponse.json({ error: "Plan not found" }, { status: 404 });

    // ── Per-ad path: merge the changes onto each picked ad's own form ──
    // No Meta call, no plan-default seeding — each ad owns its form spec so the
    // launch review can report per-ad completeness. Push creates the forms.
    if (perAd) {
      const currentAdIndex = Number.isInteger(raw.currentAdIndex) ? raw.currentAdIndex : adIndices[0];
      const { needsPrivacy } = await mergeSpecIntoCreatives(
        supabase, planId, user.id, adIndices, changesRaw || {}, currentAdIndex,
      );
      return NextResponse.json({ success: true, needsPrivacy, appliedTo: adIndices });
    }

    // ── Plan-level path: full spec is the campaign default ──
    if (getPlanLeadDestination(plan.plan_data) !== "INSTANT_FORM") {
      return NextResponse.json({ error: "This plan isn't set to an Instant Form." }, { status: 400 });
    }
    const spec = normalizeSpec(raw);
    const { url: privacyUrl } = normalizePrivacyUrl(spec.privacyPolicyUrl);
    const finalSpec = { ...spec, privacyPolicyUrl: privacyUrl || spec.privacyPolicyUrl || "" };
    const next = clearPlanLeadForm(setPlanLeadFormSpec(plan.plan_data, finalSpec));
    await supabase.from("campaign_plans").update({ plan_data: next }).eq("id", planId).eq("user_id", user.id);
    return NextResponse.json({ success: true, needsPrivacy: !privacyUrl, spec: finalSpec, appliedTo: "campaign" });
  } catch (err) {
    console.error("[plans/lead-form] error:", err);
    return NextResponse.json({ error: "Failed to save the lead form." }, { status: 500 });
  }
}

/**
 * Merge `changesRaw` (only the fields the user edited) onto each picked ad's own
 * form spec, so untouched fields survive. Each selected creative ends up with its
 * OWN complete lead_form_spec — that's what lets the launch review report per-ad
 * completeness (2 of 3 forms missing a privacy policy). Clears any stale
 * lead_form_id (forms are created at push). Returns the CURRENT ad's needsPrivacy
 * for the editor's status line. Best-effort — a missing draft is a no-op.
 */
async function mergeSpecIntoCreatives(supabase, planId, userId, adIndices, changesRaw, currentAdIndex) {
  const draft = await loadDraftRow(supabase, userId, planId);
  if (!draft?.creatives?.length) return { needsPrivacy: true };

  const idxSet = new Set(adIndices);
  let currentNeedsPrivacy = true;
  const nextCreatives = draft.creatives.map((c) => {
    if (!idxSet.has(c?.ad_index)) return c;
    const base = c.lead_form_spec && typeof c.lead_form_spec === "object" ? c.lead_form_spec : {};
    const merged = normalizeSpec({ ...base, ...changesRaw });
    const { url } = normalizePrivacyUrl(merged.privacyPolicyUrl);
    const stored = { ...merged, privacyPolicyUrl: url || merged.privacyPolicyUrl || "" };
    if (c.ad_index === currentAdIndex) currentNeedsPrivacy = !url;
    return { ...c, lead_form_spec: stored, lead_form_id: null, lead_form_name: null };
  });
  // Only the ads whose form changed are written. A failed write is logged rather than
  // thrown: the plan-level form spec already saved, and this is the per-ad copy of it.
  await saveCreatives(supabase, userId, planId, nextCreatives, { base: draft.creatives })
    .catch((err) => console.error("[lead-form] per-ad form spec not saved:", err.message));
  return { needsPrivacy: currentNeedsPrivacy };
}
