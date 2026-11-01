/**
 * meta_setup: the Meta pieces a campaign needs, pixel events, interests and the instant form
 * (step 3, one tool for three). Registered when any of them applies.
 */
import { mergeTool } from "./mergeTool";
import { createMapPixelEventsTool } from "@/lib/ai/agents/converse/tools/mapPixelEvents";
import { createSearchInterestsTool } from "@/lib/ai/shared/searchInterestsTool";
import { createCreateLeadFormTool } from "@/lib/ai/shared/createLeadForm";
import { getPlanLeadDestination } from "@/lib/ads/plan/planAccessors";

/** Which actions apply this turn. Pure. */
export function metaSetupAvailability(ctx = {}) {
  const plan = Boolean(ctx.plan && ctx.planId);
  const leads = ctx.plan?.objective === "OUTCOME_LEADS" || ctx.plan?.objective === "LEADS";
  return {
    pixel_events: !Boolean(ctx.building),
    interests: plan && Boolean(ctx.metaAccessToken),
    lead_form: plan && Boolean(ctx.metaAccessToken) && leads && getPlanLeadDestination(ctx.plan) === "INSTANT_FORM",
  };
}

export function createMetaSetupTool(ctx = {}) {
  const on = metaSetupAvailability(ctx);
  return mergeTool({
    description:
      "Set up what Meta needs. "
      + "pixel_events: once you know a campaign is Sales or Leads, check whether their pixel has events worth mapping, and do what the answer says: offer the connect link, say nothing, or introduce the card in a line. Never guess what an event means from its name. "
      + "interests: real Meta interests and audience sizes for terms grounded in what the product is and who buys it, while settling a new ad set's targeting. "
      + "lead_form: save the instant form to a leads plan once you have a privacy policy URL, the contact fields and any questions.",
    actions: {
      pixel_events: { tool: createMapPixelEventsTool(ctx), ...(!(on.pixel_events) && { why: "This campaign's research already read the pixel." }) },
      interests: { tool: createSearchInterestsTool(ctx), ...(!(on.interests) && { why: "Needs a plan open and Meta connected." }) },
      lead_form: { tool: createCreateLeadFormTool(ctx), ...(!(on.lead_form) && { why: "Only for a leads plan using the instant form." }) },
    },
  });
}
