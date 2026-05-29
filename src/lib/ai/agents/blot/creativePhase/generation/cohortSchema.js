/**
 * Structured output schema for a WHOLE cohort — every angle, every ad,
 * generated in one pass so the model can guarantee the set is mutually
 * distinct.
 *
 * ## Why batch the whole set (2026-05-27)
 *
 * The old pipeline generated one ad per LLM call. Each call only saw the
 * *opening line* of prior ads in the same angle — never their headlines,
 * never ads in other angles. So the model was structurally blind to what
 * already existed and repeated headlines/hooks across the cohort. Generating
 * the entire set in one pass makes distinctiveness a generation constraint
 * the model can actually satisfy: it holds every headline and opening in
 * view as it writes. The `differentiation_plan` field forces it to commit to
 * a per-ad distinctiveness map BEFORE writing any copy.
 *
 * Each ad reuses the slot-architecture v1 shape (see singleAdSchema.js):
 * strategy_reasoning → primary_text_breakdown → primary_text → headline →
 * cta, plus an `ad_index` + `angle_label` tag so runBatch can map each
 * generated ad back onto its seeded cohort row.
 */

import { z } from "zod";
import { META_LIMITS } from "./metaLimits.js";
import { slotEntrySchema, META_CTAS } from "./singleAdSchema.js";

export const cohortAdSchema = z.object({
  // Tags that map this ad back onto a seeded cohort row. The prompt lists
  // the exact targets (ad_index → angle) the model must fill.
  ad_index: z.number().int().min(0)
    .describe("The target ad_index this ad fills. Must match exactly one target from the prompt's target list."),
  angle_label: z.string().min(1)
    .describe("The angle label this ad belongs to, copied verbatim from its target."),

  // CoT per ad — kept concise. The cross-ad strategy lives in the top-level
  // differentiation_plan; this is just this ad's framework + citations + the
  // one-line reason it's distinct from the rest.
  strategy_reasoning: z.string().min(20)
    .describe("Concise (1-2 sentences): the framework you're using, which review/brand facts you'll cite, and the ONE way this ad is distinct from every other ad in the set. Don't restate the whole differentiation_plan."),

  primary_text_breakdown: z.array(slotEntrySchema).min(2).max(6)
    .describe("Body broken into one entry per framework slot in order (HOOK, PAYOFF, PROOF, ASK for HPPA), following THIS ad's angle framework. Each entry has slot name, the sentence text, and a citation if the slot requires one. Keep each beat tight — the HOOK must be a scroll-stopper under ~60 chars."),
  primary_text: z.string().min(20).max(META_LIMITS.primary_text.api_max)
    .describe("REQUIRED — must equal primary_text_breakdown.map(s => s.text).join(' '). The HOOK + PAYOFF must fit inside the first 125 chars (Meta's 'See more' cut). Whole body typically ~200 chars."),
  headline: z.string().min(3).max(META_LIMITS.headline.api_max)
    .describe("Headline (Meta titles[0]). Aim for under 40 chars. Must be distinct from every other ad's headline in this set — no two headlines may lead with the same number, claim, or phrasing."),
  description: z.string().min(0).max(META_LIMITS.description.api_max).optional()
    .describe("Optional description (Meta descriptions[0]). Aim for under 27 chars. Often best to skip."),
  cta: z.enum(META_CTAS)
    .describe("Meta CTA enum value. Match awareness level: SHOP_NOW/ORDER_NOW for product-aware+, LEARN_MORE/SEE_MORE for problem-aware, SIGN_UP/SUBSCRIBE for lead/list."),
});

export const cohortCreativeSchema = z.object({
  // FIRST — the global distinctiveness brain. Written before any ad copy.
  // One line per ad_index showing its distinct headline angle + opening
  // hook, proving no two ads collide. This is what makes whole-set
  // generation actually solve the duplication problem.
  differentiation_plan: z.string().min(40)
    .describe("FIRST, before writing any ad: one line per ad_index stating its distinct headline angle and its distinct opening hook. Show that no two ads share a headline, an opening line, or a primary appeal. Then write the ads to deliver on this plan."),
  ads: z.array(cohortAdSchema).min(1).max(40)
    .describe("One entry per target in the prompt's target list — exactly that many, no more, no fewer. Each entry's ad_index + angle_label must match a target."),
});
