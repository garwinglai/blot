/**
 * Structured output schema for a single ad — slot-driven body, hard
 * caps at Meta API limits, char-based not word-based.
 *
 * ## What changed in slot-architecture v1 (2026-05-26, HPPA 2026-05-28)
 *
 *   - Body is generated as a slot breakdown (HOOK/PAYOFF/PROOF/ASK for the
 *     HPPA v1 framework) instead of free-form. The model has to satisfy each
 *     slot's named purpose. Derived `primary_text` is breakdown.join(" ").
 *   - Reasoning moves to FIRST field (`strategy_reasoning`) so the model
 *     thinks before writing — chain-of-thought best practice per Anthropic
 *     docs. Reasoning AS the last field is rationalization, not reasoning.
 *   - Char-count caps replace word-count refinements. Hard cap = Meta's
 *     API rejection threshold (META_LIMITS[*].api_max). The prompt
 *     targets the display threshold; the schema only rejects unshippable
 *     copy. Going into the "yellow zone" (over display, under api) is
 *     allowed and flagged as a warning by validateGeneratedAd.
 *   - WORD_TARGETS removed. Editor field UI shows char counts (n/cap)
 *     with zone coloring derived from META_LIMITS, not word counts.
 *
 * ## Why slot breakdown not free-form
 *
 * Asking the LLM for "a body about X" produces generic ad-speak because
 * the training data is dominated by mediocre online copy. Forcing it to
 * fill named slots in order ({slot: "HOOK", text: ..., source: ...})
 * makes the model apply marketing structure it already knows but won't
 * reach for unprompted. The framework lives in frameworks.js; the schema
 * just requires the breakdown shape.
 *
 * The derived primary_text (joined string) is what cohort_drafts +
 * bridge + Meta push read. The breakdown is preserved on the cohort row
 * for future per-slot regeneration and (optional) visible slot editor.
 */

import { z } from "zod";
import { META_LIMITS } from "./metaLimits.js";

/**
 * The buttons Blot may put on an ad.
 *
 * ⚠️ EVERY ONE OF THESE MUST BE A BUTTON META WILL ACTUALLY RENDER, because this
 * list is what the owner picks from in Blot's plan. An option that cannot ship
 * is a promise the dashboard makes and the push breaks, and the owner then finds
 * a different button on their ad than the one they approved.
 *
 * ⚠️ GET_STARTED WAS REMOVED ON 2026-08-19. It was on this list, a plan chose it,
 * and `link_data.call_to_action` — the field that carries the button on the
 * multi-wording path — refuses it. All 14 were probed against a live ad account;
 * that one alone failed. It was briefly mapped to SIGN_UP instead, which is worse
 * than removing it: the ad would quietly carry a button the owner never chose.
 *
 * Re-probe before adding to this list. Meta's accepted set differs by field and
 * by destination, and the docs do not say so.
 */
export const META_CTAS = [
  "SHOP_NOW", "LEARN_MORE", "SIGN_UP", "GET_OFFER", "ORDER_NOW",
  "BOOK_NOW", "DOWNLOAD", "SUBSCRIBE", "CONTACT_US", "APPLY_NOW",
  "GET_QUOTE", "WATCH_MORE", "SEE_MORE",
];

// One entry in primary_text_breakdown. `slot` is uppercase framework
// slot name (HOOK, PAYOFF, etc.). `source` is the citation —
// "review:<id>" or "brand_fact:<key>" or "product:<field>" — null when
// the slot doesn't require citation OR when the model genuinely had no
// source. validateGeneratedAd warns on missing source for required-
// citation slots.
export const slotEntrySchema = z.object({
  slot: z.string().min(1).max(40)
    .describe("Uppercase framework slot name (e.g. HOOK). Must match the framework's slot list."),
  text: z.string().min(2).max(META_LIMITS.primary_text.api_max)
    .describe("The sentence(s) for this slot. Be concise — one sentence is usually right, the HOOK is often a fragment. Multiple sentences only if the slot's purpose genuinely needs them."),
  source: z.string().nullable()
    .describe("Citation for any specific claim in this slot. Format: 'review:<id>' | 'brand_fact:<key>' | 'product:<field>' | null. Required when the framework's slot says so."),
});

export const singleAdCreativeSchema = z.object({
  // CoT FIRST — Claude best practice. The model picks the framework + plans
  // the body before writing it. Reasoning at the END is just rationalization.
  strategy_reasoning: z.string().min(40)
    .describe("FIRST: state the angle's awareness level, the framework you're using and why, the headline strategy you're using and why, the per-slot plan for the body, and which review/brand facts you'll cite. THEN write the fields below."),

  // Body = sequence of named slots. The framework (PAS for v1) tells the
  // model how many slots and what their purposes are. Schema requires
  // 2-6 entries to keep it bounded.
  primary_text_breakdown: z.array(slotEntrySchema).min(2).max(6)
    .describe("Body broken into one entry per framework slot in order (HOOK, PAYOFF, PROOF, ASK for HPPA). Each entry has slot name, the sentence text, and a citation if the slot requires one. Keep each beat tight — the HOOK especially must be a scroll-stopper under ~60 chars."),

  // Derived = breakdown.map(s => s.text).join(" "). Schema requires it
  // explicitly so we can hard-cap on Meta's API limit and so downstream
  // (bridge + push) can read a single string. runBatch validates that
  // derived === breakdown-joined to catch drift.
  /**
   * ⚠️ CAPPED AT display_max, NOT api_max, AND THE SCHEMA IS WHERE IT BINDS.
   *
   * This was `.max(2200)` with a describe() asking for "~200 chars" against a
   * 125-char cut, so the only enforceable rule was Meta's rejection threshold.
   * Every one of the eight bodies on live plan 6dfaf726 ran 185-267 chars and
   * truncated. A zod cap makes the AI SDK retry, which is the difference between
   * a constraint and a suggestion — the prompt had been asking nicely for months.
   */
  primary_text: z.string().min(20).max(META_LIMITS.primary_text.display_max)
    .describe(`REQUIRED — must equal primary_text_breakdown.map(s => s.text).join(' '). HARD LIMIT ${META_LIMITS.primary_text.display_max} characters, the point Meta cuts the feed with "...See more". The WHOLE body must land inside it, not just the opening: copy past that point is not read, so it is not written. Do NOT open by repeating the sentence that appears on the image — the reader is already looking at it, and repeating it spends half the visible space saying nothing new.`),

  description: z.string().min(0).max(META_LIMITS.description.api_max).optional()
    .describe("Description (Meta descriptions[0]) — the support line under the headline on placements that render it. ALWAYS write one: a short, concrete reinforcement (offer, guarantee, specific proof), not a restatement of the headline. Aim for under 27 chars so it survives hard truncation."),

  /**
   * ⚠️ ALTERNATES ARE REWORDINGS, NEVER NEW ARGUMENTS. Meta serves up to 5
   * primary texts and 5 headlines per ad and picks per impression, so these are
   * the highest-leverage free thing on the whole creative: no extra image, no
   * extra render, and Meta learns from far more data than Blot's own kill/scale
   * bar ever sees. The trap is that "5 headlines" quietly becomes 5 angles
   * inside one ad, which collapses the very test the three ads exist to run.
   * copyVariants.js enforces the containment mechanically; this describes it.
   *
   * ⚠️ NO PER-STRING LENGTH CAP HERE, ON PURPOSE. A `.max()` on an array member
   * fails the WHOLE object, so one over-long alternate would cost the entire ad —
   * that exact shape shipped twice this month on the carousel path. Length is a
   * deterministic drop in copyVariants instead, where losing one alternate costs
   * one alternate.
   */
  primary_text_alternates: z.array(z.string()).min(2).max(4)
    .describe("2-4 OTHER ways to say the SAME body, for Meta to rotate (bodies[1..]). Same angle, same promise, same facts — a different opening move, a different rhythm, a different emotional temperature. One may be markedly shorter. Do NOT introduce a claim, number, price or offer that is not already in primary_text, and do NOT hand back a lightly-edited copy of it: a variant that shares almost every word is discarded and wastes the slot."),

  headline: z.string().min(3).max(META_LIMITS.headline.display_max)
    .describe(`The lead headline (Meta titles[0]) — the one shown on the approval card and the one the owner signs off. HARD LIMIT ${META_LIMITS.headline.display_max} characters, the mobile feed truncation point. Use a specific strategy: number anchor, contradiction, question, identity, or counterintuitive — not generic benefit phrases. It must SELL: a headline that could sit on any ad for any product ("You ship. That's it.") argues nothing and is rejected. No identity-claim patterns like 'Transform your X'.`),

  headline_alternates: z.array(z.string()).min(2).max(4)
    .describe("2-4 OTHER headlines for the SAME ad (titles[1..]). Every one of them argues THIS ad's angle — the same tension, the same promise — in different words. Aim under 40 chars each. A headline that would fit equally well on a different ad in this campaign is the wrong headline: it means you reached for the brand's general pitch instead of this ad's argument. No new claim, number or price that is not already in the copy above."),

  cta: z.enum(META_CTAS)
    .describe("Meta CTA enum value. Match the CAMPAIGN OBJECTIVE first (the prompt's Objective block names the allowed set), then awareness within it: a Sales objective uses SHOP_NOW/ORDER_NOW (product-aware) or LEARN_MORE/SEE_MORE (problem-aware); Leads uses SIGN_UP/SUBSCRIBE/GET_QUOTE; Traffic/Awareness use LEARN_MORE/SEE_MORE (never SHOP_NOW — there's no purchase). Never a buy CTA on a non-sales objective."),
});

/**
 * Char-target ranges per field, used by validateGeneratedAd to flag
 * yellow-zone copy (over display threshold, under API hard cap). Mirrors
 * the targets stated in buildAdPrompt's "Length guidance" block.
 *
 * Replaces WORD_TARGETS from the pre-slot-architecture era. Char counts
 * are what Meta actually enforces — Meta doesn't care how many words
 * fit in 40 chars, just that there are no more than 40 chars.
 */
export const CHAR_TARGETS = {
  headline: META_LIMITS.headline,
  primary_text: META_LIMITS.primary_text,
  description: META_LIMITS.description,
};

// HOOK-slot length thresholds. The hook is the whole scroll-stop, so it's
// the one beat we hold tightest. `target` is the size we ask for in the
// prompt; `warn` is the point past which validateGeneratedAd flags it (a bit
// of slack over target so a strong 65-char hook isn't nagged, but a 120-char
// "hook" that's really a paragraph is). Soft signal — never throws.
export const HOOK_TARGET_MAX = 60;
export const HOOK_WARN_MAX = 80;

const charCount = (s) => (s || "").length;

/**
 * Post-generation soft validator. Returns an array of warnings — never
 * throws. Two warning types:
 *
 *   { type: 'length', field, char_count, display_max, api_max }
 *     The text is in the yellow zone (over display threshold). Meta will
 *     truncate or render awkwardly. Schema didn't reject because it's
 *     still under api_max.
 *
 *   { type: 'missing_citation', slot, slot_index }
 *     A breakdown slot that requires_citation has source=null. The model
 *     either made up the claim or omitted the proof. Caller decides
 *     whether to regen.
 *
 * Used by generateSingleAd to log out-of-target output for monitoring
 * and (eventually) per-slot auto-regen.
 */
export function validateGeneratedAd(generated, framework = null) {
  const warnings = [];

  // Length warnings (yellow zone)
  const checkLen = (field, text) => {
    if (text == null) return;
    const target = CHAR_TARGETS[field];
    if (!target) return;
    const n = charCount(text);
    if (n > target.display_max) {
      warnings.push({
        type: "length",
        field,
        char_count: n,
        display_max: target.display_max,
        api_max: target.api_max,
      });
    }
  };
  checkLen("headline", generated.headline);
  checkLen("primary_text", generated.primary_text);
  checkLen("description", generated.description);

  // HOOK-length warning — the hook is the scroll-stopper, held to a tighter
  // bar than the rest of the body. Independent of the framework arg: any
  // breakdown that has a HOOK slot gets checked.
  if (Array.isArray(generated.primary_text_breakdown)) {
    const hook = generated.primary_text_breakdown.find((e) => e?.slot === "HOOK");
    const hookLen = charCount(hook?.text);
    if (hook && hookLen > HOOK_WARN_MAX) {
      warnings.push({
        type: "hook_length",
        char_count: hookLen,
        target_max: HOOK_TARGET_MAX,
        warn_max: HOOK_WARN_MAX,
      });
    }
  }

  // Citation warnings — only if we have the framework to know which
  // slots require citation. Pass framework explicitly so the validator
  // stays decoupled from frameworks.js (avoids import cycles).
  if (framework && Array.isArray(generated.primary_text_breakdown)) {
    const slotMeta = new Map((framework.slots || []).map((s) => [s.name, s]));
    generated.primary_text_breakdown.forEach((entry, idx) => {
      const meta = slotMeta.get(entry.slot);
      if (meta?.requires_citation && !entry.source) {
        warnings.push({
          type: "missing_citation",
          slot: entry.slot,
          slot_index: idx,
        });
      }
    });
  }

  return warnings;
}

/**
 * Derive the joined primary_text from a breakdown array. Used by
 * runBatch to verify the model's emitted primary_text matches the
 * breakdown — protects against drift between the structured plan and
 * the flat string downstream code reads.
 */
export function joinBreakdown(breakdown) {
  if (!Array.isArray(breakdown)) return "";
  return breakdown
    .map((s) => (typeof s?.text === "string" ? s.text.trim() : ""))
    .filter(Boolean)
    .join(" ");
}
