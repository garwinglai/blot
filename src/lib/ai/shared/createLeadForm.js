/**
 * create_lead_form tool — Blot creates the Meta Instant Form for a LEADS plan
 * running the INSTANT_FORM destination, then pins it onto the plan so push
 * attaches it to the creative CTA (lead_gen_form_id).
 *
 * Unlike propose_plan_edit this has a real side effect: it creates a form on
 * the user's Facebook Page (leadgen_forms). That's asset prep, not a launch —
 * the form isn't live until the (HITL-gated) campaign push — so it runs
 * directly, the same way image generation does. Blot gathers the inputs it
 * needs in chat (privacy policy URL is mandatory; which fields; any custom
 * questions) before calling this.
 */

import { tool } from "ai";
import { z } from "zod";
import { createLeadForm } from "@/services/meta/leadForms";
import { resolvePageAccessToken } from "@/services/meta/pages";
import { getPlanLeadDestination, pinPlanLeadForm } from "@/lib/ads/plan/planAccessors";

export function createCreateLeadFormTool(context) {
  const { supabase, userId, plan, planId, metaAccessToken } = context || {};

  return tool({
    description:
      "Create the Meta Instant Form (native in-ad lead form) for this leads campaign and attach it " +
      "to the plan. Call this once you've gathered what the form needs: a privacy policy URL " +
      "(Meta REQUIRES one), which contact fields to collect (name, email, phone), and any custom " +
      "questions. Only for LEADS plans running the Instant Form destination — not for website lead " +
      "forms. The form is saved on the user's Facebook Page and pinned to the plan; push attaches it " +
      "automatically. Ask the user for anything you're missing before calling — especially the " +
      "privacy policy URL.",
    inputSchema: z.object({
      name: z.string().describe("Internal form name (not shown to leads), e.g. 'Demo request — July'."),
      privacy_policy_url: z.string().describe("URL of the business's privacy policy. Meta mandates this."),
      standard_fields: z
        .array(z.enum(["full_name", "first_name", "last_name", "email", "phone", "city", "company_name", "job_title"]))
        .optional()
        .describe("Prefill contact fields to collect. Defaults to full_name + email. Keep it short — fewer fields lift completion."),
      custom_questions: z
        .array(
          z.object({
            label: z.string().describe("The question shown to the lead."),
            options: z.array(z.string()).optional().describe("Multiple-choice options; omit for a free-text answer."),
          })
        )
        .optional()
        .describe("Extra qualifying questions. Each added question lowers completion, so only ask what matters."),
      headline: z.string().optional().describe("Optional intro-screen headline."),
      description: z.string().optional().describe("Optional intro-screen paragraph."),
      thank_you_title: z.string().optional().describe("Thank-you screen title. Defaults to a sensible line."),
      thank_you_body: z.string().optional().describe("Thank-you screen body. Defaults to a sensible line."),
      website_url: z.string().optional().describe("Optional link on the thank-you screen (e.g. the site)."),
    }),
    execute: async ({
      name, privacy_policy_url, standard_fields, custom_questions,
      headline, description, thank_you_title, thank_you_body, website_url,
    }) => {
      if (!plan || !planId) {
        return JSON.stringify({ error: "No active plan. Create the campaign plan first, then add its lead form." });
      }
      const objective = plan.objective || plan.campaign?.objective;
      const isLeads = objective === "OUTCOME_LEADS" || objective === "LEADS";
      if (!isLeads) {
        return JSON.stringify({ error: "Instant Forms are only for leads campaigns. This plan isn't a leads plan." });
      }
      if (getPlanLeadDestination(plan) !== "INSTANT_FORM") {
        return JSON.stringify({
          error: "This campaign is set to send leads to a website, not an Instant Form. Switch the destination to Instant Form first (Campaign setup), then create the form.",
        });
      }
      if (!metaAccessToken) {
        return JSON.stringify({ error: "Meta isn't connected. Connect the ad account in Settings, then create the form." });
      }

      // Resolve the Page + a Page token (forms are owned by the Page).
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
      if (!pageId) {
        return JSON.stringify({ error: "No Facebook Page is selected. Pick a Page in the launch review, then create the form." });
      }
      const pageToken = await resolvePageAccessToken(metaAccessToken, pageId, integration?.metadata?.page_access_token);
      if (!pageToken) {
        return JSON.stringify({ error: "Couldn't get permission to manage forms on your Facebook Page. Reconnect the Page in Settings and try again." });
      }

      let form;
      try {
        form = await createLeadForm(pageToken, pageId, {
          name,
          privacyPolicyUrl: privacy_policy_url,
          standardFields: standard_fields,
          customQuestions: custom_questions,
          headline, description,
          thankYouTitle: thank_you_title,
          thankYouBody: thank_you_body,
          websiteUrl: website_url,
        });
      } catch (err) {
        return JSON.stringify({ error: `Meta rejected the form: ${err.message}` });
      }

      // Pin the form onto the plan — the approved plan is the contract push runs.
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

      return JSON.stringify({
        success: true,
        form: { id: form.id, name: form.name },
        message: `Created and attached the Instant Form "${form.name}". It'll collect ${(standard_fields || ["full_name", "email"]).join(", ")}${custom_questions?.length ? ` plus ${custom_questions.length} custom question${custom_questions.length === 1 ? "" : "s"}` : ""}. You can edit it from the campaign's Creatives step.`,
      });
    },
  });
}
