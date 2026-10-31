/**
 * meta_setup with action lead_form tool — Blot configures the Meta Instant Form for a LEADS plan
 * running the INSTANT_FORM destination by saving its SPEC onto the plan.
 *
 * It does NOT call Meta. The plan is a spec; the real leadgen_form is created at
 * push time (ensureLeadFormsForPush) alongside the campaign, so configuring a
 * form never makes a live Meta call and no permission error can surface here.
 * Blot gathers the inputs it needs in chat (privacy policy URL is mandatory;
 * which fields; any custom questions) before calling this.
 */

import { tool } from "ai";
import { z } from "zod";
import { getPlanLeadDestination, setPlanLeadFormSpec, clearPlanLeadForm } from "@/lib/ads/plan/planAccessors";

export function createCreateLeadFormTool(context) {
  const { supabase, userId, plan, planId } = context || {};

  return tool({
    description:
      "Set up the Meta Instant Form (native in-ad lead form) for this leads campaign by saving it " +
      "to the plan. Call this once you've gathered what the form needs: a privacy policy URL " +
      "(Meta REQUIRES one), which contact fields to collect (name, email, phone), and any custom " +
      "questions. Only for LEADS plans running the Instant Form destination — not for website lead " +
      "forms. This saves the form onto the plan; Meta creates it automatically when the campaign " +
      "launches. Ask the user for anything you're missing before calling — especially the privacy " +
      "policy URL.",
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
      const spec = {
        name,
        privacyPolicyUrl: privacy_policy_url,
        standardFields: standard_fields || ["full_name", "email"],
        customQuestions: custom_questions || [],
        headline: headline || null,
        description: description || null,
        thankYouTitle: thank_you_title || null,
        thankYouBody: thank_you_body || null,
        websiteUrl: website_url || null,
      };

      // Persist the spec onto the plan — NO Meta call. Push creates the form.
      // Clear any legacy pre-created form id so push rebuilds from this spec.
      const nextPlanData = clearPlanLeadForm(setPlanLeadFormSpec(plan, spec));
      const { error: dbError } = await supabase
        .from("campaign_plans")
        .update({ plan_data: nextPlanData })
        .eq("id", planId)
        .eq("user_id", userId);
      if (dbError) {
        console.error("[meta_setup with action lead_form] persist failed:", dbError.message);
        return JSON.stringify({ error: "I couldn't save the form to the plan. Try again in a moment." });
      }

      return JSON.stringify({
        success: true,
        message: `Saved the Instant Form "${name}". It'll collect ${spec.standardFields.join(", ")}${custom_questions?.length ? ` plus ${custom_questions.length} custom question${custom_questions.length === 1 ? "" : "s"}` : ""}. Meta creates it automatically when you launch. You can edit it from the campaign's Creatives step.`,
      });
    },
  });
}
