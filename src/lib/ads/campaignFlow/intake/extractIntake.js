/**
 * Read the campaign intake out of the conversation: the daily budget, the goal,
 * whether the owner handed either one to Blot or asked to go ahead without fixing
 * what research found missing, and the numbers only they know (a close rate, what a
 * lead is worth, what a result really costs them today).
 *
 * A fast, non-reasoning model, because this runs before the turn starts and the owner
 * is waiting. Every value it returns is checked against the owner's own words by
 * verifyIntake before anything uses it.
 */
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { verifyIntake } from "./verifyIntake";

const RECENT_MESSAGES = 12;

/** Anthropic refuses a schema with more than this many nullable fields, and the whole read fails. New numbers use 0 for unsaid, new choices "unsaid". */
export const MAX_NULLABLE_FIELDS = 16;

export const intakeSchema = z.object({
  budget_amount: z.number().nullable().describe("The number they said they will spend, as written. Null if they never named one."),
  budget_period: z.enum(["day", "week", "month"]).nullable().describe("What that amount covers. Null if no amount."),
  budget_deferred_quote: z.string().nullable().describe("Their exact words handing the budget to you, e.g. 'you pick the budget'. Null otherwise."),
  goal: z.string().nullable().describe("What they want more of, in a few plain words, e.g. 'trial signups'. Null if never said."),
  goal_quote: z.string().nullable().describe("Their exact words the goal came from."),
  goal_deferred_quote: z.string().nullable().describe("Their exact words handing the goal to you. Null otherwise."),
  objective_named: z.enum(["SALES", "LEADS", "TRAFFIC", "AWARENESS", "ENGAGEMENT"]).nullable().describe("Only when they named a campaign type outright, e.g. 'a leads campaign'."),
  objective_quote: z.string().nullable(),
  /**
   * ⚠️ NOT KNOWING THE NUMBER IS GOING AHEAD WITHOUT IT. Dogfood 2026-09-29 (0b1be2a7): asked
   * how many signups become paying, the owner said "not sure yet - first campaign." This field
   * described only skipping, so the read left it null, the step stayed open, and Blot wrote
   * angles as prose from inside it. Understanding the reply is the model's job; the field has
   * to say what counts.
   */
  continue_without_quote: z.string().nullable().describe(
    "Their exact words going ahead without the missing information: skipping it ('skip it', 'continue', 'I still want to test it') "
    + "OR saying they don't know or don't have the number Blot asked for, in any wording. Null when they gave the number, asked a "
    + "question about it, or said they will find out before going on.",
  ),
  close_rate_pct: z.number().nullable().describe("The percent of leads they say become paying customers, e.g. 25 for '1 in 4' or '25%', or 10 for a bare '1' answering 'out of every 10'. Null if never said."),
  lead_value_amount: z.number().nullable().describe("What they say one lead is worth to them, in whole currency. Null if never said."),
  subscriber_months: z.number().describe("How many months they say a subscriber keeps paying, e.g. 12 for 'about a year'. 0 if never said."),
  lifetime_value_amount: z.number().describe("What they say one paying subscriber or customer is worth over the whole time they stay, in whole currency. 0 if never said."),
  cost_per_result_amount: z.number().nullable().describe("What they say a sale or lead ACTUALLY costs them on their own ads today, in whole currency. Null for a hope or a target."),
  margin_pct: z.number().nullable().describe("The profit margin percent they state for the product. Null if never said."),
  unit_cost_amount: z.number().nullable().describe("What one unit costs them to make or deliver, in whole currency. Null if never said."),
  product_type: z.enum(["physical_product", "digital_product", "service", "subscription"]).nullable().describe("Only when they said what kind of product it is."),
  product_type_quote: z.string().nullable(),
  lead_destination: z.enum(["unsaid", "website", "instant_form"]).describe("Where they want leads to land: website (their own site) or instant_form (a form inside Facebook or Instagram). unsaid if they haven't chosen."),
});

function renderTranscript(transcript) {
  return (transcript || []).slice(-RECENT_MESSAGES)
    .map((m) => `${m.role === "user" ? "OWNER" : "BLOT"}: ${String(m.content || "").slice(0, 800)}`)
    .join("\n\n");
}

export async function extractIntake({ transcript, productTitle = null, meter, generate = generateObjectWithFallback }) {
  const prompt = [
    `Read this conversation about a Meta ad campaign${productTitle ? ` for ${productTitle}` : ""}.`,
    "Pull out only what the OWNER said. Quotes must be copied from the owner's messages exactly.",
    "Leave a field null when the owner has not said it. Never infer a number.",
    "",
    renderTranscript(transcript),
  ].join("\n");

  try {
    const { object } = await generate("fast", { schema: intakeSchema, prompt, temperature: 0, meter }, "claude-haiku");
    return verifyIntake(object, transcript);
  } catch (err) {
    console.warn("[extractIntake] failed (non-fatal):", err?.message || err);
    return verifyIntake(null, transcript);
  }
}
