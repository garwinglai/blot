/**
 * ensureLeadFormsForPush — create the Meta Instant Forms a leads plan needs, at
 * PUSH time, from the specs saved in the fact sheet.
 *
 * The plan is a spec: the form editor persists a lead_form_spec onto plan_data
 * (campaign default) and onto per-ad creatives (overrides), but never touches
 * Meta. This runs once at push, right before the campaign is created, and turns
 * those specs into real leadgen_forms on the Page — the same place every other
 * Meta write happens. That's why configuring a form makes no live Meta call and
 * a permission problem surfaces here, at launch, with the rest.
 *
 * It fills the exact fields push already consumes:
 *   - each generated ad's `metadata.lead_form_id` (per-ad CTA form)
 *   - the returned `planFormId` (the campaign-default fallback the caller injects
 *     as `plan_data.lead_form_id`, which resolveAdSetOptimization reads).
 * So push.js is untouched — only the source of the id moved from save to push.
 *
 * Forms are deduped by spec content: N ads sharing one spec create ONE form.
 * Never throws — returns { error } (plain-language) so the caller degrades to a
 * clean 502 before any campaign is created.
 */

import { createLeadForm } from "@/services/meta/leadForms";
import { resolvePageAccessToken } from "@/services/meta/pages";
import { getPlanLeadFormSpec, getPlanLeadDestination } from "@/lib/ads/plan/planAccessors";
import { getAdSets, getAdSetDestination } from "@/lib/ads/plan/adSetAccessors";
import { friendlyLeadFormError } from "./friendlyLeadFormError";

/** Stable key for spec dedup — same content → same key regardless of field order. */
function specKey(spec) {
  return JSON.stringify({
    p: spec?.privacyPolicyUrl || "",
    f: [...(spec?.standardFields || [])].sort(),
    q: (spec?.customQuestions || []).map((x) => ({ l: x?.label || "", o: x?.options || [] })),
    h: spec?.headline || "",
    d: spec?.description || "",
    tt: spec?.thankYouTitle || "",
    tb: spec?.thankYouBody || "",
    w: spec?.websiteUrl || "",
  });
}

/** Does any ad set on this plan run the Instant Form destination? */
function planHasInstantForm(planData) {
  const objective = planData?.objective || planData?.campaign?.objective;
  if (objective !== "LEADS" && objective !== "OUTCOME_LEADS") return false;
  const adSets = getAdSets(planData);
  if (adSets.length) return adSets.some((a) => getAdSetDestination(planData, a) === "INSTANT_FORM");
  return getPlanLeadDestination(planData) === "INSTANT_FORM";
}

/**
 * @param {Object}   args
 * @param {Object}   args.planData
 * @param {Object[]} args.generatedAds  MUTATED in place: metadata.lead_form_id set per ad.
 * @param {string}   args.accessToken   user/system Meta token (to resolve a Page token)
 * @param {string}   args.pageId
 * @param {string?}  args.storedPageToken  metadata.page_access_token, if captured at connect
 * @param {string?}  args.storedPageId  the Page that token belongs to (metadata.page_id). A
 *   campaign can pin its own Page, so the stored token is only usable when the two agree —
 *   see resolvePageAccessToken.
 * @param {string}   args.campaignName  for the internal form name
 * @param {Function} [args.log]
 * @returns {Promise<{ planFormId: string|null, planFormName: string|null, error?: string, rawError?: string }>}
 */
export async function ensureLeadFormsForPush({
  planData, generatedAds = [], accessToken, pageId,
  storedPageToken = null, storedPageId = null,
  campaignName = "Leads", log,
}) {
  const noop = () => {};
  const emit = typeof log === "function" ? log : noop;

  if (!planHasInstantForm(planData)) return { planFormId: null, planFormName: null };
  if (!pageId) {
    return { planFormId: null, planFormName: null, error: "No Facebook Page is connected. Connect a Page before pushing." };
  }

  const pageToken = await resolvePageAccessToken(accessToken, pageId, { storedPageToken, storedPageId });
  if (!pageToken) {
    return {
      planFormId: null, planFormName: null,
      error: "I couldn't get permission to manage forms on your Facebook Page. Reconnect the Page in Settings and try again.",
    };
  }

  // Form names must be UNIQUE per Page — Meta rejects a duplicate (subcode
  // 1892019, "Form Name already exists"). The name is internal (never shown to
  // leads), and forms aren't editable, so a re-push or a second distinct spec
  // each needs its own name. Append a short token that's unique to THIS push plus
  // a per-form index, so creation never collides with an earlier attempt.
  const runToken = (globalThis.crypto?.randomUUID?.() || Date.now().toString(36)).slice(0, 6);
  const cache = new Map(); // specKey -> { id, name }
  let formIndex = 0;

  // Create one Meta form per unique spec. On the first failure, stop and return a
  // friendly line — the caller aborts the push before creating any campaign.
  async function ensure(spec) {
    if (!spec) return null;
    const key = specKey(spec);
    if (cache.has(key)) return cache.get(key);
    const name = `${campaignName} — Instant Form ${++formIndex} · ${runToken}`;
    const form = await createLeadForm(pageToken, pageId, { name, ...spec });
    const rec = { id: form.id, name: form.name };
    cache.set(key, rec);
    emit("lead_form_created", { formId: form.id });
    return rec;
  }

  try {
    // Campaign default (the ad-set-level fallback push reads via plan lead_form_id).
    const planSpec = getPlanLeadFormSpec(planData);
    const planForm = planSpec ? await ensure(planSpec) : null;

    // Per-ad overrides: each ad's own spec, else the campaign default.
    for (const ad of generatedAds) {
      const adSpec = ad?.metadata?.lead_form_spec || null;
      const rec = adSpec ? await ensure(adSpec) : planForm;
      if (rec?.id) {
        ad.metadata = { ...(ad.metadata || {}), lead_form_id: rec.id };
      }
    }

    // If the plan had no default spec but per-ad specs made forms, use the first
    // as the ad-set-level fallback so a form ad set never resolves to no form.
    const fallback = planForm || cache.values().next().value || null;
    return { planFormId: fallback?.id || null, planFormName: fallback?.name || null };
  } catch (err) {
    console.error("[ensureLeadFormsForPush] Meta rejected form:", err?.message);
    return {
      planFormId: null, planFormName: null,
      error: friendlyLeadFormError(err?.message), rawError: err?.message || null,
    };
  }
}
