/**
 * The shape of a campaign strategy as Blot proposes it.
 *
 * Structure only. The prose the owner reads is Blot's, in its own format; this is what
 * the math, the creatives step and the build read, so nothing downstream depends on the
 * model retyping its own plan. Lengths are left open on purpose: a schema that rejects
 * a sentence one word too long loses the whole strategy.
 *
 * Ads are listed one per ad, in order. Their position is their identity (Ad 1 is index
 * 0) and ads sharing an angle label test the same angle.
 */
import { z } from "zod";
import { AWARENESS_STAGES, ANGLE_STRATEGIES } from "@/lib/ai/agents/blot/creativePhase/generation/frameworks";
import { OBJECTIVES } from "../research/researchRecord";

export const EVIDENCE_SOURCES = Object.freeze(["product", "brand", "page", "account", "economics", "history", "creatives", "owner"]);
export const OFFER_TYPES = Object.freeze(["discount_percent", "discount_fixed", "free_shipping_threshold", "bundle", "guarantee", "lead_magnet", "subscribe_and_save"]);

const adSchema = z.object({
  angle: z.string().describe("The angle in a few plain words. Ads that share this label test the same angle."),
  angle_strategy: z.enum(ANGLE_STRATEGIES).describe("The buyer motivation it attacks. No two angles in a set share one."),
  buyer_reason: z.string().describe("The specific reason this buyer acts on it."),
  awareness: z.enum(AWARENESS_STAGES).describe("What this ad's reader already knows."),
  hook: z.string().describe("The opening line of the ad, word for word."),
  primary_text: z.string().describe("The ad's primary text as it will run."),
  headline: z.string().describe("The headline under the image."),
  creative_source: z.enum(["owner_asset", "owner_reference", "generate"]).describe("owner_asset: a finished ad or photo they shared runs in this slot. owner_reference: a new picture is made from an ad they shared. generate: a new picture from the product and the angle."),
  asset_id: z.string().nullable().describe("The [asset <id>] of the shared image this ad uses. Null when it is generated or uses a Research reference."),
  from_owner: z.boolean().describe("True when the owner wrote this angle, hook or copy earlier in the conversation."),
});

export const strategyInputSchema = z.object({
  objective: z.enum(OBJECTIVES),
  objective_why: z.string().describe("Why this objective, from what the research found."),
  daily_budget_cents: z.number().int().positive(),
  budget_origin: z.enum(["owner_stated", "blot_recommended"]).describe("owner_stated when they named the number, blot_recommended when you chose it."),
  duration_days: z.number().int().min(3).max(90).describe("How long the test runs before the first real decision."),
  geo_scope: z.enum(["local", "city", "regional", "national", "international"]),
  geo_places: z.array(z.string()).describe("Cities, state codes or country codes for the scope. Empty for local (the business address is used) or a US national campaign."),
  lead_destination: z.enum(["WEBSITE", "INSTANT_FORM"]).nullable().describe("LEADS only: where leads are captured. Null for other objectives."),
  close_rate_pct: z.number().min(0).max(100).nullable().describe("LEADS only: the share of leads that become customers, as the owner stated it. Null when they have not."),
  buyer: z.object({
    who: z.string(),
    does_today: z.string().describe("What they do about the problem now."),
    believes: z.string().describe("A belief that stands between them and buying."),
    friction: z.string().describe("What stops them once they want it."),
    trigger: z.string().describe("The moment the problem bites."),
  }),
  awareness: z.enum(AWARENESS_STAGES).describe("The centre of gravity for the whole set."),
  offer: z.object({
    type: z.enum(OFFER_TYPES),
    description: z.string().describe("The offer as the buyer reads it."),
    margin_impact_pct_points: z.number().nullable().describe("Margin points the offer costs. Null when the owner has not confirmed a figure."),
  }).nullable().describe("Null means full price."),
  ads: z.array(adSchema).min(1).max(12),
  findings: z.array(z.object({
    claim: z.string().describe("A finding the strategy rests on, stated plainly."),
    source: z.enum(EVIDENCE_SOURCES).describe("Which part of the research it comes from, or owner for something they said."),
  })).min(1),
  change_summary: z.string().nullable().describe("On a revision: what changed from the last version and why. Null on the first proposal."),
});
