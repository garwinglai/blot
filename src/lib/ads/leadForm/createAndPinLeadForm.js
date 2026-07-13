/**
 * createAndPinLeadForm — create a Meta Instant Form and pin it onto a plan.
 *
 * Shared by two callers so the Meta write + plan pin live in ONE place:
 *   - build_campaign (auto-creates a simple name + email form at build time
 *     when the leads plan runs the Instant Form path — "just build it").
 *   - the create_lead_form chat tool (LLM-gathered spec: custom fields,
 *     questions, a specific privacy URL).
 *
 * Resolves the Page + a Page token (forms are owned by the Page, not the ad
 * account) and pins { id, name } to plan_data so push attaches lead_gen_form_id.
 * Never throws — returns { error } so callers can degrade to a plain note.
 */

import { createLeadForm } from "@/services/meta/leadForms";
import { resolvePageAccessToken } from "@/services/meta/pages";
import { pinPlanLeadForm } from "@/lib/ads/plan/planAccessors";

/**
 * @returns {Promise<{ form?: {id,name}, error?: string }>}
 */
export async function createAndPinLeadForm({ supabase, userId, metaAccessToken, planId, spec }) {
  if (!metaAccessToken) return { error: "Meta isn't connected. Connect the ad account in Settings, then create the form." };
  if (!planId) return { error: "No plan to attach the form to." };

  const { data: integration } = await supabase
    .from("user_integrations")
    .select("metadata")
    .eq("user_id", userId)
    .eq("platform", "meta")
    .eq("is_active", true)
    .not("ad_account_id", "is", null)
    .limit(1)
    .maybeSingle();
  const pageId = integration?.metadata?.page_id || null;
  if (!pageId) return { error: "No Facebook Page is selected. Pick a Page in the launch review, then create the form." };

  const pageToken = await resolvePageAccessToken(metaAccessToken, pageId, integration?.metadata?.page_access_token);
  if (!pageToken) return { error: "Couldn't get permission to manage forms on your Facebook Page. Reconnect the Page in Settings and try again." };

  let form;
  try {
    form = await createLeadForm(pageToken, pageId, spec);
  } catch (err) {
    return { error: `Meta rejected the form: ${err.message}` };
  }

  // Pin onto the plan — the approved plan is the contract push runs.
  const { data: planRow } = await supabase
    .from("campaign_plans")
    .select("plan_data")
    .eq("id", planId)
    .eq("user_id", userId)
    .maybeSingle();
  if (planRow?.plan_data) {
    await supabase
      .from("campaign_plans")
      .update({ plan_data: pinPlanLeadForm(planRow.plan_data, { id: form.id, name: form.name }) })
      .eq("id", planId)
      .eq("user_id", userId);
  }

  return { form };
}

/**
 * Best-effort privacy-policy URL for an auto-created form. Meta mandates one,
 * but a list-building "just build it" flow shouldn't stop to ask. Point it at
 * the business's own site origin (a real, non-404 URL) as a placeholder the
 * user can correct — never a guessed /privacy subpath that might 404.
 *
 * @param {string|null} siteUrl - the plan's landing/site URL (may be bare host)
 * @returns {string|null}
 */
export function derivePrivacyUrlPlaceholder(siteUrl) {
  if (!siteUrl || typeof siteUrl !== "string") return null;
  let u = siteUrl.trim();
  if (!u) return null;
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  try {
    return new URL(u).origin;
  } catch {
    return null;
  }
}
