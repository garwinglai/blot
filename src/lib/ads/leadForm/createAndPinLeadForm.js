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
import { pinPlanLeadForm, setPlanLeadFormSpec } from "@/lib/ads/plan/planAccessors";
import { friendlyLeadFormError } from "./friendlyLeadFormError";

/**
 * @returns {Promise<{ form?: {id,name}, error?: string }>}
 */
export async function createAndPinLeadForm({ supabase, userId, metaAccessToken, planId, spec, pin = "plan" }) {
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
    // Log the raw Meta error for us; hand the user a plain-language line.
    console.error("[createAndPinLeadForm] Meta rejected form:", err?.message);
    return { error: friendlyLeadFormError(err?.message) };
  }

  // Pin onto the plan as the campaign default — the approved plan is the
  // contract push runs. Also store the spec so the editor repopulates on reopen.
  // pin:"none" skips this (the per-ad path writes the form onto specific
  // creatives itself and manages the default separately).
  if (pin === "none") return { form };

  const { data: planRow } = await supabase
    .from("campaign_plans")
    .select("plan_data")
    .eq("id", planId)
    .eq("user_id", userId)
    .maybeSingle();
  if (planRow?.plan_data) {
    let next = pinPlanLeadForm(planRow.plan_data, { id: form.id, name: form.name });
    next = setPlanLeadFormSpec(next, spec);
    await supabase
      .from("campaign_plans")
      .update({ plan_data: next })
      .eq("id", planId)
      .eq("user_id", userId);
  }

  return { form };
}
