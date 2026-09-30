/**
 * Creative-plan SCHEMAS — the angle-proposal shape Blot fills when locking
 * angles.
 *
 * This file used to also hold the propose/revise/confirm_creative_plan TOOLS
 * (the "gated trio"), now removed — the live creative phase locks angles via
 * lock_creative_angles (simple/generateCreativeSet.js), which imports the
 * schemas below. Kept as a schemas-only module so that import path stays put.
 */

import { z } from "zod";
import { AVAILABLE_AD_FORMATS, VIDEO_ADS_ENABLED } from "@/lib/ads/creative/videoAdsEnabled";
import { FRAMEWORK_IDS, HEADLINE_STRATEGIES, ANGLE_STRATEGIES, AWARENESS_STAGES } from "../generation/frameworks";
import { ALL_BEAT_NAMES } from "../generation/carouselBeats";
import { MAX_CAROUSEL_CARDS } from "@/lib/ads/cohortDraft/cohortDraftShape";

// Anchor source enum — must match the types renderAnchorBlock surfaces in
// the [ANCHORS] system-prompt section. Forces Blot to ground every angle
// in a real signal type, not a free-text citation.
/**
 * ⚠️ AN ENUM WITH NO TRUTHFUL OPTION PRODUCES A FALSE ANSWER, NOT A REFUSAL.
 *
 * Live 2026-09-10 two angles were stored with `anchor_source: "product_description"`.
 * Neither quote came from the product description — both were `branding.value_props`
 * entries, character for character. The model was not being careless; there was no
 * value_props option, no pain_points option, and no [ANCHORS] block to check against,
 * so it picked the nearest label and moved on.
 *
 * The four added here are the sources the planning prompt actually renders now, so the
 * field can be answered honestly. `value_prop` is deliberately listed LAST and called
 * out in the description, because an angle anchored on a capability line is the weakest
 * kind and naming it should feel like an admission.
 *
 * `pain_point` and `use_case` were among them until 2026-09-29, when the brand kit
 * stopped deriving and rendering those fields. An option with no source behind it is
 * the same false answer pointing the other way, so they went with the fields.
 */
export const ANCHOR_SOURCE_TYPES = [
  "review",
  "brand_voice_example",
  "past_winner",
  "landing_page",
  "page_finding",
  "positioning",
  "owner_said",
  "product_description",
  "brand_voice_rule",
  "value_prop",
];

export const angleProposalSchema = z.object({
  label: z.string().min(1)
    .describe("Plain, descriptive name (3-6 words) the user can pick at a glance — state what the angle SELLS, not a cutesy ad headline. These examples span DIFFERENT products on purpose — derive the equivalent for THIS product from its own reviews and brand, never copy them. Good: 'Cheaper than salon visits', 'Won't fog on cold runs', 'Made by ER nurses', '20% off first order'. Bad (cutesy headlines): 'The Foggy Problem', 'Ditch the Salon', 'Don't Squint'."),
  // Legacy free-text framework field — kept for backward compat with
  // existing tests/data. New work uses body_framework below which is
  // enum-typed and actually drives generation.
  framework: z.string().optional(),
  // ⚠️ `awareness_level` USED TO SIT HERE and it was the bug. Two fields, one
  // concept: this one had no .describe() so no model ever filled it, while
  // `awareness` below carries the guidance and every model fills it. Everything
  // downstream read THIS one. One name now — see toBoxAngle in seedCohort.js.
  // ad_count_in_angle is OPTIONAL at proposal time — Blot may oversupply
  // angles (8 candidates for a 3-angle test) without committing to a per-
  // angle ad split until the user picks. Defaults to 0 = "not assigned yet".
  // At confirm_creative_plan time the selected angles must have positive
  // counts summing to confirmed_counts.ad_count.
  ad_count_in_angle: z.number().int().min(0).default(0),
  rationale: z.string().min(10),
  // Verbatim anchor citation. Forces grounding — every angle must trace to
  // a real piece of brand signal, not LLM intuition. PREFER unique anchors
  // across the cohort: if two angles need the same anchor, the second one
  // must do meaningfully different strategic work (different angle_strategy).
  // Repeated anchor across angles with no strategic differentiation is the
  // single biggest cohort-quality failure mode.
  anchor_quote: z.string().min(8)
    .describe("Verbatim snippet from the anchor source that powers this angle. Must be real text from [ANCHORS] — never fabricate. PREFER unique anchors across the cohort. If you reuse an anchor, the angle_strategy MUST be different from the other angle using the same anchor."),
  anchor_source: z.enum(ANCHOR_SOURCE_TYPES)
    .describe("Where the quote actually came from. Name it HONESTLY — if you took the line from the brand's value propositions, say value_prop, do not say product_description. 'page_finding' and 'positioning' are in the [ANGLE FEEDSTOCK] and [THE DIAGNOSIS] blocks; 'owner_said' is something the user typed in this thread. ⚠️ value_prop is the WEAKEST anchor there is — it is the company describing itself, so an ad built on one reads like a brochure. If more than one angle in the set is anchored on a value_prop, go back to the feedstock and find a real buyer reason instead."),
  // Differentiation forcing function — answers 'why can't a competitor in
  // this category claim this same angle?' If you can't answer this in one
  // sentence, the angle is generic slop and shouldn't be proposed.
  competitor_differentiation: z.string().min(10)
    .describe("One sentence: why a competitor in this category can't claim this same angle. If you can't answer, drop the angle."),
  // Buyer reason — THE DISTINCT REASON this person takes the objective
  // action. This is the load-bearing diversity dimension, one level above
  // angle_strategy: two angles can carry different angle_strategy labels and
  // still sell the SAME core benefit ("it looks good" as pain, then identity,
  // then social proof). That cohort tests one hypothesis three times. Forcing
  // a unique buyer_reason per angle is what makes the test actually teach.
  buyer_reason: z.string().min(12)
    .describe("The DISTINCT reason this person buys / signs up — the specific purchase driver this angle sells OR the specific objection it removes. Must be materially different from every other angle's. Two angles selling the same core benefit is a failed cohort even when their angle_strategy labels differ. Phrase it as the buyer's reason, not a strategy label. These examples are from DIFFERENT products — derive THIS product's real reasons from its reviews/brand, don't copy: 'it survives the dishwasher unlike the cheap ones', 'it fits in a carry-on', 'my knees stopped aching on long shifts'."),
  // Angle strategy — THE MOTIVATION the angle attacks. Required, because
  // this is the load-bearing diversity dimension. Two angles with the same
  // angle_strategy are functionally the same angle — they test the same
  // hypothesis. The whole point of an N-angle cohort is to test N different
  // buyer motivations. Without enforced diversity here, the cohort collapses
  // to "8 framings of the same lever" and the test teaches nothing.
  // Awareness — WHAT THE READER ALREADY KNOWS when this ad interrupts them. A
  // second axis to angle_strategy, and the one that decides whether the strategy
  // can land at all: cost_value is a strong lever and completely wasted on
  // someone who has never heard of the product.
  //
  // It also governs how much on-image furniture the ad should carry, which is
  // why every ad currently looks identical — nothing was deciding this, so the
  // brief pass wrote a headline, callouts and a button for all of them.
  // ⚠️ REQUIRED, NOT OPTIONAL, AND THAT IS DELIBERATE. Optional is how this field
  // spent months being silently absent: the sibling `awareness_level` was the one
  // every consumer read, nothing ever wrote it, and no test could catch it because
  // the value was allowed to be missing. Required is what makes the stamp
  // guaranteed rather than likely.
  //
  // The cost of getting this wrong is asymmetric and unrecoverable. Awareness is
  // stamped at BUILD time or never — a campaign that runs without it can never be
  // compared against one that ran with it, however much analysis is added later.
  // A schema retry is invisible to the owner; a null here is a permanently
  // unlearnable campaign.
  //
  // Safe to require: the model already fills it on 11 of 11 live drafts even while
  // optional, because this .describe() is what it reads.
  awareness: z.enum(AWARENESS_STAGES)
    .describe("REQUIRED. What this ad's reader ALREADY KNOWS: unaware (doesn't know they have the problem) / problem_aware (feels it, doesn't know solutions exist) / solution_aware (knows solutions, not yours) / product_aware (knows yours, hasn't bought) / most_aware (ready, needs a reason now). Pick the stage this angle actually speaks to. SPREAD the cohort across stages rather than stacking one — a set of five most_aware offer ads only ever talks to people already at the finish line. Sub-threshold budgets should concentrate on solution_aware and product_aware, where conversion is cheapest; add problem_aware only when there is volume to buy reach. This drives how loud the ad's layout should be, so getting it wrong makes an ad that looks nothing like what its reader needs."),
  angle_strategy: z.enum(ANGLE_STRATEGIES)
    .describe("Which buyer motivation this angle attacks. PICK ONE, and NO TWO ANGLES IN A SET MAY SHARE ONE — if you cannot find a unique motivation for an angle, drop it rather than duplicate. The full list is pain / urgency / time_saving / effort_saving / identity / status / novelty / risk_reversal / social_proof / authority / objection / cost_value / offer / comparison. ⚠️ objection (the thing they believe that is wrong), comparison (why not the alternative they are already looking at) and urgency (why now rather than eventually) are the three most under-used and are usually where a non-obvious angle lives — reach for them before defaulting to pain and cost_value. CONDITIONAL: social_proof ONLY when real reviews or sales data exist, and offer ONLY when a real promotion exists — never invent either."),
  // Strategy decisions surfaced to the user at proposal time so they can
  // see+approve them BEFORE generation runs. Today these are derived inside
  // the per-ad prompt; making them load-bearing at the angle level means
  // the user reviews them as part of the angle, not as a hidden detail.
  body_framework: z.enum(FRAMEWORK_IDS).optional()
    .describe("Which body framework drives this angle's copy structure. LEAVE IT OFF unless you have a specific reason to override: the angle's awareness stage already selects the right one — unaware and problem_aware take HPPA (Hook-Payoff-Proof-Ask), solution_aware takes BAB (Hook-After-Bridge-Ask), product_aware takes PROOF_REVERSAL (Hook-Proof-Objection-Ask), most_aware takes OFFER_URGENCY (Hook-Stack-Reason-Ask). Set it only to deliberately run a different structure than the stage implies. AIDA has no slots built and falls back to HPPA."),
  headline_strategy: z.enum(HEADLINE_STRATEGIES).optional()
    .describe("Which headline strategy this angle's headline will use. Vary across the cohort for diversity — don't propose three angles all using number_anchor. Pick the strategy that the anchor_quote supports best. Optional during transition; v2 will be required."),
  // The ACTUAL hook line you showed the user — the concrete opening the ad leads
  // with, not the abstract strategy. This is the creative the user APPROVED, and
  // it's the single source of truth for the copy: generation leads with it (and
  // writes distinct variations for an angle's extra ads) instead of re-inventing
  // a generic hook from scratch (the "same bland lines every time" bug). Without
  // it, the specific hook you proposed in chat is discarded at build.
  hook: z.string().optional()
    .describe("The exact scroll-stopping HOOK LINE you proposed to the user for this angle — the concrete opening the ad will lead with, in their-facing words. These examples are from DIFFERENT products to show the SHAPE only — write THIS product's hook from its own reviews/brand, NEVER copy them: \"Your knife set shouldn't need a manual\", \"Still scrubbing burnt pans at 11pm?\", \"The jacket that survived 40 washes\". Pass the line you actually showed the user; generation leads with it. Omit only if you genuinely proposed no specific hook."),
  // The creative FORMAT this angle is best expressed in — Blot's grounded pick
  // from the format playbook (message fit + what's buildable). Surfaced to the
  // user with the angle. Optional: defaults to image when omitted. NOTE: at
  // plan/build time the generator only auto-produces single images (+ a user's
  // drop-in clip as video); a carousel or AI-video recommendation is surfaced as
  // a next step, not silently auto-built (see formatSelectionPlaybook).
  // ⚠️ THE ENUM ITSELF IS THE GATE. Video is off in production (see
  // videoAdsEnabled.js) and a prompt line asking Blot not to pick it is a
  // suggestion — an enum that has no "video" in it is not. Nothing is deleted:
  // flip VIDEO_ADS_ENABLED and the option comes back here and everywhere else.
  recommended_format: z.enum(AVAILABLE_AD_FORMATS).optional()
    .describe(
      `The format you AGREED with the user for this angle (${AVAILABLE_AD_FORMATS.join(" | ")}). `
      + "REQUIRED whenever the ad should be a carousel — if you omit it, the ad is built as a "
      + "single IMAGE no matter what you discussed in chat. Set it to match what you and the "
      + "user landed on. Defaults to image when omitted."
      + (VIDEO_ADS_ENABLED
        ? " REQUIRED for video too."
        : " Video is NOT available: it is coming soon and cannot be built or offered right now."),
    ),
  // WHAT EACH CAROUSEL CARD ARGUES. Only read when recommended_format is
  // "carousel", and the difference between a carousel and three copies of one ad.
  //
  // ⚠️ THE CARDS USED TO BE ASSIGNED POSITIONALLY from one hardcoded list of
  // camera positions (hero shot, close-up, in use), so every carousel on the
  // platform ran the same three moves whatever it argued — and with no separate
  // product to stage, "hero shot" and "in use" resolve to the same picture.
  // Dogfooded 2026-08-17: a SaaS carousel came back as the SAME split-screen
  // rendered three times. Which beats suit an argument is a judgment, so it is
  // made here with the angle in view, and validated against the menu this
  // business can reach (see carouselBeats.js).
  card_beats: z.array(z.enum(ALL_BEAT_NAMES)).max(MAX_CAROUSEL_CARDS).optional()
    .describe(
      `CAROUSEL ONLY. The ordered argument each card makes (${ALL_BEAT_NAMES.join(" | ")}). `
      + "One beat per card, in swipe order, never the same beat twice — a repeated beat is a "
      + "repeated card. Card 1 should be `hook`: a carousel nobody swipes has no second card. "
      + "Put `close` last, where the offer lands. Pick the beats THIS angle needs rather than a "
      + "default set: a risk-reversal angle wants `objection`, an unfamiliar category wants "
      + "`problem` before `solution`, a range of variants wants `range`. Use `proof` ONLY when "
      + "real reviews or real numbers exist for this business — an invented stat or a "
      + "paraphrased quote is worse than dropping the card. Omit the field entirely for single "
      + "images, and omit it if you have no view, in which case a sensible argument is used.",
    ),
  // CONFIRM-TIME ONLY: the user's shared images earmarked for this angle's ads.
  // Binds each asset_id to a seeded box (in order: ad 1's image, ad 2's, ...) so
  // BUILDING reads the assignment as a hard fact instead of re-inferring it.
  provided_image_asset_ids: z.array(z.string()).optional()
    .describe("confirm_creative_plan only: asset_id(s) of the user's shared images to bind to THIS angle's ads, in order (first id → this angle's first ad, etc.). Use the ids from the vision catalog in [CREATIVE PHASE]. Bind an ad-ready image to the angle it matches so the box knows to use it as-is. Omit for ads you'll generate from scratch. Don't reuse an id across angles."),
});

export const assetMappingSchema = z.object({
  // 0-based position of the ad this image is for, in angle order (angle 1's
  // ads come first, then angle 2's, ...). Out-of-range entries are ignored.
  ad_index: z.number().int().min(0),
  // WHICH POOL the image comes from. A competitor/reference ad dragged in from
  // the Research panel is deliberately NOT a library asset (no `assets` row, so
  // it never shows up in the user's Assets panel) — which means it has no
  // asset_id to name. Those entries set source:"reference" and asset_id:null;
  // build_campaign resolves the actual url server-side from the conversation's
  // flagged reference ads. Without this the reference had no way in at all and
  // was silently dropped, and the ad generated from scratch.
  source: z.enum(["library", "reference"]).default("library")
    .describe("Which pool this image comes from. \"library\" = an image with an [asset <id>] you can name (the user's uploads, their catalog images, anything you generated in chat). \"reference\" = an ad the user dragged in from the Research panel — it has NO [asset <id>] on purpose, so pass asset_id: null and the server resolves it. When the user points at a Research ad (\"copy this ad\", \"use this reference\"), you MUST use source: \"reference\" — there is no id to look up and omitting the entry silently drops their reference."),
  asset_id: z.string().uuid().nullable().default(null)
    .describe("The [asset <id>] for a library image. MUST be null when source is \"reference\"."),
  // HOW to use the user's image — the provenance-clean sources. Blot only
  // ever uses images the USER shared; never its own prior generations.
  //   drop_in   — their finished ad; use it EXACTLY as-is, generate nothing.
  //   replicate — keep THIS ad's exact layout, swap in the product + their words.
  //   like_this — recreate THIS image's look/composition around the product.
  //   seed      — generate a new scene using this as the product base image.
  // ⚠️ NO DEFAULT — the default WAS the bug. `drop_in` means "publish this file as
  // the ad, generate nothing", and it was what an entry got when the model said
  // nothing at all. Dogfooded 2026-08-13 on a live account: a screenshot shared as
  // a REFERENCE was bound drop_in and became a live ad. The most destructive of
  // the four options must never be the one you land on by omission, so this is
  // required and the model has to choose. build_campaign additionally refuses
  // drop_in for any image the vision pass did not call ad-ready.
  use: z.enum(["drop_in", "replicate", "like_this", "seed"])
    .describe("How to use the image for this ad. drop_in = their finished ad, used exactly as-is (no generation). replicate = keep the reference ad's EXACT layout, crop, lighting and text placement, swapping in only the user's product and words — for \"copy this ad\", \"replicate it exactly\", \"same layout\". like_this = recreate the look and feel but RESTAGE the scene — for \"something like this\", \"in that style\". seed = generate a fresh scene using this image as the product base. replicate vs like_this is the USER'S call, not yours — ask them in one line if their wording hasn't already settled it."),
  // ⚠️ EVIDENCE FOR ONE SPECIFIC OVERRIDE, AND ONLY THAT ONE.
  //
  // An image the vision pass calls a FINISHED AD defaults to drop_in: the owner
  // already made an ad, and running it costs nothing and matches what they have.
  // Choosing to GENERATE instead (replicate / like_this / seed) throws that work
  // away and spends their money, so it is the one direction that has to be asked
  // for. Dogfooded 2026-08-17: the owner wrote "Do not generate a new image for
  // it, do not recreate it, just use those exact pixels", Blot agreed in chat
  // ("Image runs pixel-for-pixel unchanged"), then sent use:"replicate" and
  // returned an image that looked nothing like their file.
  //
  // Their words are the only thing that can authorize it, and build_campaign
  // checks this against what they really typed — paraphrase and invention fail.
  // Leave it null in every other case; it is not a general-purpose reason field.
  owner_said: z.string().nullable().default(null)
    .describe("ONLY when using a FINISHED AD (ad-ready) for generation instead of running it as-is: the words the USER actually typed asking for a new image, quoted verbatim. This is checked against their real messages — do not paraphrase, do not write it yourself, and do not quote yourself. If they never asked for a new image, use drop_in and leave this null."),
  reasoning: z.string(),
});

export const gapSchema = z.object({
  kind: z.enum(["asset_shortage", "aspect_ratio", "voice_data", "past_learnings", "budget_constraint"]),
  detail: z.string(),
  severity: z.enum(["info", "warn", "blocker"]),
});

// NOTE: the `creativePlanProposalSchema` wrapper + its propose/revise tools were
// removed with the gated trio. lock_creative_angles consumes angleProposalSchema
// directly. If the cross-angle "unique angle_strategy" guard is ever wanted in
// the live path, re-add it there — don't resurrect a tool to hold it.
