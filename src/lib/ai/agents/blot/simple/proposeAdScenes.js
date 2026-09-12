/**
 * propose_ad_scenes — draft the PICTURE for each ad and put it to the owner.
 *
 * The second creative gate (issue #8). Agreeing the angles used to be the last
 * word before Blot wrote a ~200-word image prompt alone and spent credits on it.
 * The owner saw the result, not the decision. Three ads shipped wrong because of
 * it: a claim stated four times, a third-party wordmark, a reference brand's logo.
 *
 * This renders NOTHING. It returns the drafted scenes as facts and Blot puts them
 * in chat as a short summary block; the owner replies in their own words ("make the
 * card show the refund", "keep it", "go"). Same shape as ask_redraw_options, and
 * the same reason: four fixed rows is a poll, and someone with a specific picture in
 * mind can say it in one sentence.
 *
 * ## ⚠️ N ads means N SEPARATE art-director calls
 *
 * angleDirection.js records the failure this avoids: one call that saw every angle
 * at once anchored, and the whole set came back as the same flat shot. So this fans
 * out one call per ad, each told which registers its siblings took, and never asks a
 * single call to write N scenes. Concurrency is fine; a shared prompt is not.
 *
 * ## What the owner sees
 *
 * The SCENE only — the concrete description of the picture. Not the render tail
 * (`Square 1:1 crop`, hex codes, the trademark line), which is machine plumbing and
 * reads as a bug. renderCreative appends that after approval.
 */

import { tool } from "ai";
import { z } from "zod";
import { unaddressedFailures, SHOT_FAILURES } from "@/playbooks/videoAdPlaybook";
import { artDirectAd } from "@/lib/ai/agents/blot/creativePhase/generation/artDirectAd";
import { stripBannedFromText } from "@/lib/ai/shared/voicePrimitives";
import { generateReplicationConcept } from "@/lib/ai/agents/blot/creativePhase/generation/generateReplicationConcept";
import { registerForAdIndex, hexes } from "@/lib/ai/agents/blot/creativePhase/generation/buildArtDirectorPrompt";
import {
  ALL_REGISTER_NAMES, registerNamesForBusinessType, resolveBusinessType,
} from "@/lib/ai/agents/blot/creativePhase/generation/businessTypeRegisters";
import { angleHash, readApprovedScenes, persistApprovedScenes } from "@/lib/ads/creative/approvedScenes";
import { fetchProductGrounding } from "@/lib/ai/shared/productImages";
import { resolveBrandLogoUrl } from "@/lib/ads/creative/resolveBrandLogo";
import { resolvePeopleSource, canDepictPerson } from "@/lib/ads/creative/resolvePeopleSource";
import { resolveReviewProof, canQuoteCustomer, reviewsFromAnchors } from "@/lib/ads/creative/resolveReviewProof";
import { resolveProofInventory, printableProof } from "@/lib/ads/creative/proofInventory";
import { VIDEO_ADS_ENABLED } from "@/lib/ads/creative/videoAdsEnabled";
import { ownerWords, ownerReallySaid, ownerJustAffirmed } from "./ownerQuote";
import {
  readCampaignDiagnosis, diagnosisSettled, bypassCampaignDiagnosis,
} from "@/lib/ads/business/campaignDiagnosis";
import { resolvePictureWords } from "@/lib/ads/creative/ownerPictureWords";
import { readExcusedImages, persistExcusedImages } from "@/lib/ads/creative/excusedSharedImages";
import { adLabelList } from "@/lib/ads/creative/adNumbering";
import { readStrategyWithLegacy } from "@/lib/ads/strategy/legacyStrategy";
import { fieldValue, fieldStatus } from "@/lib/ads/strategy/readStrategy";
import { persistStrategyField } from "@/lib/ads/strategy/persistStrategy";
import {
  STATUS as STRATEGY_STATUS,
  SOURCE as STRATEGY_SOURCE,
} from "@/lib/ads/strategy/strategyShape";

const MAX_ADS = 12;

/** One ad's angle, as the LLM hands it over. Mirrors angleProposalSchema's core. */
/**
 * The extra direction a VIDEO ad needs, appended to whatever the user asked for.
 *
 * ⚠️ THIS FLIPPED once the plan side moved to reference-to-video. While a clip was made by
 * ANIMATING a designed still, the lock had to forbid an action — image-to-video continues
 * whatever the frame depicts, so "the pad caught mid-toss" completed its toss and by 3.78s
 * the ad was a picture of an empty drum. The safe instruction then was "pick the frozen
 * moment just before or after".
 *
 * That produced clips where nothing happened: five seconds of a near-photograph with a
 * slight drift. Reference-to-video builds the scene AROUND the real product instead, so an
 * action is now both possible and required — the product is a tracked reference and cannot
 * drift out of itself.
 *
 * What survives unchanged: one continuous action (the model interpolates, it cannot cut),
 * the product whole in the last frame, and no lettering — the words are burned on
 * afterwards by burnTextPlates.
 */
function videoSceneLock(userChange) {
  const lock =
    "THIS AD IS A FIVE-SECOND CLIP, and the scene is BUILT AROUND the real product rather "
    + "than animated from a still, so describe WHAT HAPPENS, not a frozen moment. "
    + "(1) ONE CONTINUOUS ACTION, in one place, with one subject: a dog walking over and "
    + "settling onto it, a hand lifting it into an open machine, water beading and running "
    + "off. A video model INTERPOLATES rather than cuts, so a second beat elsewhere becomes "
    + "a morph — three beats in five seconds is what smeared a dog into a pet mat on a real "
    + "render. "
    + "(2) The product must be fully in frame when the action finishes; the last frame is "
    + "what the viewer is left holding. "
    + "(3) NO words, letters, annotations, arrows or logotype anywhere: type cannot survive "
    + "five seconds of generation, and this ad's words are added afterwards as a clean "
    + "overlay. "
    + "(4) An ordinary room and natural light, shot like real footage rather than a studio "
    + "commercial.";
  return userChange ? `${userChange}\n\n${lock}` : lock;
}

const adSceneInputSchema = z.object({
  ad_index: z.number().int().min(0).describe("0-based position of this ad in the set."),
  angle_label: z.string().min(1).describe("The angle this ad argues, as agreed with the user."),
  // ⚠️ THE OWNER HAS READ THIS LINE. Pass the wording you actually put to them in the
  // angles beat, not a fresh take on it — the picture is now held to this line, and a
  // rewrite here rewrites what they agreed to.
  hook: z.string().optional()
    .describe(
      "The approved opening line this ad's copy leads with, word for word as you put it "
      + "to the owner. The picture is held to it: on_image_text may say MORE, but a line "
      + "that says it differently is refused and the agreed one is set instead.",
    ),
  buyer_reason: z.string().optional().describe("The distinct reason THIS buyer acts."),
  /**
   * ⚠️ THIS FIELD HAD NO `.describe()`, WHICH IS THE SAME AS NOT HAVING THE FIELD.
   *
   * angleProposalSchema records the identical bug one file over: it carried TWO awareness
   * keys, one described and one silent, every model filled the described one, and every
   * reader read the silent one — so the whole awareness mechanism ran in its default for
   * months. Verified again on the live scenes of 2026-09-11: not one of them carried an
   * awareness key, so the shot menu's awareness partition and AWARENESS_CHROME did
   * nothing on any chat-drafted ad.
   *
   * Left a loose string rather than an enum on purpose — an enum that trips fails the
   * WHOLE object and loses the shot (see artDirectAd's LIMITS). The value is matched
   * leniently downstream and falls back to the campaign's settled stage.
   */
  awareness: z.string().optional()
    .describe(
      "What THIS ad's reader already knows: unaware / problem_aware / solution_aware / "
      + "product_aware / most_aware. Per ad, not per set — SPREAD the set across stages "
      + "rather than stacking one, because five ads all written for people at the finish "
      + "line only ever talk to people already there. It decides how loud the layout is, "
      + "so an ad with the wrong stage looks nothing like what its reader needs.",
    ),
  // ⚠️ IS THIS AD A VIDEO? Dogfooded 2026-08-12: this tool had no idea, and drafted a
  // video ad's scene exactly like a still — "the pad caught mid-toss into an open
  // washing machine" with a handwritten annotation and an arrow. Two things went wrong
  // in the render, both traceable to that one blind spot:
  //
  //   the words did not survive. The arrow was gone by 3.15s and the lettering had
  //   drifted by 4.41s. Generation cannot hold type steady for five seconds, and the
  //   owner's decision is that video carries no burned-in words anyway — they live in
  //   the ad's primary text and headline.
  //
  //   the product left the frame. Image-to-video CONTINUES the action the frame depicts,
  //   whatever the camera instruction says. A pad caught MID-TOSS completes its toss, so
  //   by 3.78s the ad was a picture of an open drum with the product gone. The last frame
  //   is what the viewer is left holding.
  // ⚠️ VIDEO IS REMOVED FROM THIS ENUM IN PRODUCTION (videoAdsEnabled.js). The scene
  // beat is the second place a clip can enter a campaign, independently of the
  // angle's recommended_format — so gating only the angle would still let a video
  // shot be drafted here. Nothing below is deleted; the video lock and its whole
  // rationale stay for the branch that turns this back on.
  media_format: z.enum(VIDEO_ADS_ENABLED ? ["image", "video"] : ["image"]).optional()
    .describe(
      "\"video\" when this ad's angle runs as a clip. It changes the scene in two ways that "
      + "matter: NO words in the picture (they warp over five seconds, and a video ad's words "
      + "live in its primary text and headline), and the moment must be one the product stays "
      + "IN once it plays. A frame caught mid-action finishes that action — mid-toss into a "
      + "machine means the product is gone by the end. Pick the moment just BEFORE or just "
      + "AFTER instead: the pad resting half-in the open drum, a hand holding it at the door.",
    ),
  // ⚠️ THE WORDS ON THE PICTURE. Without this the ad argues NOTHING visually.
  //
  // The scene is drafted here, at planning time, before any ad copy exists — and the
  // approved scene then bypasses artDirectAd at render, which is where an ad's
  // overlay claim used to be injected. Net effect, dogfooded 2026-08-11: campaign ads
  // came back showing invented interface chrome ("Campaign Ready", "Launch") and no
  // reason to care. A scroller learns nothing about what this business does. Meta
  // truncates the text above the image to "... See more", so the picture is often the
  // only argument that gets read.
  /**
   * ⚠️⚠️ WHAT THE OWNER ASKED THE PICTURE TO LOOK LIKE — AND IT HAD NO WAY IN.
   *
   * The art director already honours owner direction: buildArtDirectorPrompt has a
   * block headed [THE USER ASKED FOR THIS — NON-NEGOTIABLE] that says "everything
   * they named must be in the shot, exactly as they described it". But it was fed
   * from ONE place — `revise.user_change` — which only exists once a shot has been
   * drafted and the owner has asked for a change. On the FIRST draft the field was
   * always null, so anything they said up front was left behind in the chat.
   *
   * Dogfooded 2026-08-17. The brief read "Angle 1: copy this for blot
   * #Automation.png Update the image from coffee to a product business". The ad
   * came back with the reference's coffee cup untouched, because the words
   * "update the image from coffee to a product business" existed nowhere in the
   * scene, the schema, or the prompt. The owner had to see a wrong ad and ask
   * again to be heard the first time.
   *
   * ⚠️ THEIR WORDS, NOT YOURS. This block is NON-NEGOTIABLE downstream, so anything
   * written here overrides the art director's own judgement. Filling it with your
   * own ideas does not add direction, it removes the design freedom that produces a
   * good ad — and locks in a choice the owner never made. Null is the correct value
   * whenever they did not say how the picture should look.
   */
  user_direction: z.string().max(400).optional()
    .describe(
      "ONLY what the OWNER said about how THIS ad's picture should look, in their words — "
      + "\"change the coffee to a product business\", \"use a dark background\", \"put my product "
      + "on a marble counter\". It is passed to the art director as a lock: everything named here "
      + "must appear exactly as described, and it overrides what the art director would have "
      + "chosen. So pass it ONLY when they actually described the picture, and never your own "
      + "art direction, your summary of the angle, or the copy. If they said nothing about how "
      + "it should look, omit this.",
    ),
  // ⚠️ THE OWNER'S OWN AD COPY, AND IT USED TO BE PARAPHRASED AWAY. Live 2026-08-19
  // the brief said the second angle was "still losing money on Meta ads? let blot
  // analyze your campaign for free". Blot read that back verbatim twice, as the
  // angle, and the owner approved it — then on_image_text came back "Stop wasting
  // your Meta budget". A different line, and it dropped the free analysis, which was
  // the hook. Their words survived three turns and were overwritten at the last one.
  //
  // Not a length problem: theirs was 31 characters against a 60-character slot. It
  // simply was not asked for, because nothing here said the owner might have already
  // written the line.
  owner_words: z.string().optional()
    .describe(
      "The EXACT words the OWNER said should appear on this ad's picture, copied from "
      + "their own message, when they wrote a line themselves. People brief an angle by "
      + "writing the ad copy for it (\"test: still losing money on Meta ads?\"), and that "
      + "line is the one they want set — not your version of it. Pass it here character "
      + "for character, no cleanup, no rephrasing, no trimming: it is checked against "
      + "what they actually typed and a paraphrase is refused. When it is set it BECOMES "
      + "the words on the picture and your on_image_text is ignored for this ad. Omit it "
      + "when they described an angle but wrote no line — then on_image_text is yours to "
      + "write, which is the normal case.",
    ),
  // ⚠️ NO LENGTH CAP, and its absence is the decision. A 60-character max lived here
  // and cost every ad a worse headline to enforce a number nobody had measured. It was
  // never Meta's — Meta dropped its 20% text rule in 2021 and does not read the letters
  // inside an image. Length is a craft call the line itself makes.
  on_image_text: z.string().optional()
    .describe(
      // ⚠️ OMIT IT FOR VIDEO, and that is not the same instruction as "it will be
      // ignored for video". The tool already refuses to draw words on a clip's frame,
      // and stopped echoing them back — but the model READS BACK WHAT IT PASSED, so it
      // still told the owner "On-image text: 'Toss it in. Pull it out clean.'" about an
      // ad that will carry no words. The only fix is for it not to be written.
      "OMIT THIS ENTIRELY when media_format is \"video\" — a clip carries no words (they "
      + "warp over five seconds, and a video ad's wording lives in its primary text and "
      + "headline). Passing it for a video is not just ignored, it makes you promise the "
      + "owner text the ad will not have. "
      + "For an IMAGE ad: the claim to SET IN THE PICTURE for this ad. WRITE THE BEST "
      + "HEADLINE THIS AD COULD HAVE — there is no character limit, so let the argument "
      + "decide the length. Short is usually stronger and a headline that can be read at a "
      + "glance beats one that cannot, but a guarantee that needs its condition stated "
      + "(\"Run ads through Blot for 3 months. Don't earn back your fee? We refund it.\") "
      + "earns the words it takes. Never cut a claim down to the point that it stops "
      + "arguing. "
      + "IF YOU HAVE ALREADY PUT A HOOK TO THE OWNER, THIS CARRIES IT — repeat it, or extend "
      + "it (\"Machine washable. Just toss it in.\" carries \"Just toss it in\"). A line that "
      + "reworks it is refused, because they agreed to the wording, not the gist. "
      // ⚠️⚠️ IT MUST ARGUE THIS AD'S OWN ANGLE, and nothing said so. Dogfooded
      // 2026-08-17: the ad whose angle WAS "3-month challenge + refund guarantee"
      // came back reading "AI manages your ads. You keep the profit." — a generic
      // automation line, which is a different ad's angle. Its own copy had the
      // right headline ("Your ads pay back in 3 months"), so the picture and the
      // words under it argued two different things, and the one thing the owner
      // wanted tested never appeared in the only part of the ad most people read.
      + "IT ARGUES THIS AD'S ANGLE — the picture is where that angle either lands or does not, "
      + "so a guarantee angle says the guarantee, a speed angle says the speed, and a line that "
      + "would fit any of this campaign's other ads means this one is not carrying its angle at "
      + "all. It must hit the PAIN and "
      + "name the THING, so a stranger who reads only these words knows what is being sold: "
      + "\"Fire your Meta ads agency\", \"Meta campaigns in 60 seconds\", \"$3k/mo agency work "
      + "for $59\". A claim that could belong to any company in any category is a wasted ad — "
      + "\"Cancel your agency\" is too vague (agency for WHAT?), and \"Campaign Ready\", "
      + "\"Launch\" or \"Automated\" say nothing at all. Write one for every ad. "
      + "⚠️ UNLESS THE OWNER ALREADY WROTE IT: if they gave you a line for this ad, it "
      + "goes in owner_words character for character and yours is ignored here. Their "
      + "wording is the thing being tested. "
      // ⚠️⚠️ THIS RULE PRINTED THE BAD PHRASE, AND THE AD DREW IT.
      //
      // It closed by naming the over-promise to avoid — that a subscription-fee
      // refund is not "no profit, full refund". Dogfooded 2026-08-17: the guarantee
      // ad came back reading "No profit? Full refund." The rule's own example, set
      // at display size in a paid ad, promising to refund a business's ad spend
      // whenever they fail to turn a profit — a far bigger commitment than the one
      // the owner actually offers, and one a reader could hold them to.
      //
      // This repo already knows why (feedback_image_prompts_positive_and_short): a
      // named prohibition summons the thing. The rule is now the POSITIVE shape a
      // promise has to keep — say what is refunded, and what triggers it — with no
      // wrong version written down to be copied.
      + "A PROMISE NAMES WHAT IS PROMISED AND WHAT TRIGGERS IT. Shortening is where a guarantee "
      + "quietly grows: keep the THING that comes back (the subscription fee, the first month) and "
      + "the CONDITION that returns it (the ads didn't earn that fee back), because a reader is "
      + "owed exactly what these words say and nothing less. If both do not fit in the picture, "
      + "put the smaller, true version there and let the primary text carry the full terms.",
    ),
  /**
   * ⚠️ THE SHOT TYPE IS A JUDGEMENT, AND IT USED TO BE A SLOT NUMBER.
   * `registerForAdIndex` is `names[i % names.length]`, so a 3-ad set drew registers
   * 0, 1 and 2 — every time, for every business of that type. Three Blot campaigns
   * on 2026-08-17 came back as card / big type / physical object, three times, and
   * "conversation" (a chat thread, message bubbles, a prompt being typed) sat at
   * index 7, unreachable — for a product that IS a chat interface.
   *
   * You know what this business is and what each angle argues, so you pick. That is
   * the same division of labour as everywhere else here: the menu and the facts are
   * given, the judgement is yours. Omit it and the positional pick still applies.
   */
  // ⚠️ THE FRAME HAD NOWHERE TO END, and this field is what ends it. The `big type on
  // brand colour` register composes around something low in the frame, and this path
  // once passed nothing — live 2026-08-19: two ads, headline across the top, bottom 40%
  // of the square empty. Nothing renders wrong; it is just unfinished, which is the one
  // defect a validity gate can never catch.
  //
  // ⚠️ IT WAS `cta` UNTIL 2026-09-09 AND IT DREW A DEAD BUTTON. artDirectAd turned it
  // into `button: "..."` plus "draw it as a solid rounded pill", which is an interactive
  // element that does not work — prohibited by Meta's Nonexistent Functionality policy,
  // and redundant besides, because Meta renders the ad's real call-to-action beneath the
  // picture from `call_to_action_type`. Same space, same job, a fact instead of a control.
  reassurance: z.string().optional()
    .describe(
            'OPTIONAL. The small line of fine print that removes the last objection before someone '
            + 'acts — 2-5 words, a FACT rather than an instruction ("7-day free trial", "No credit '
            + 'card required", "Free returns", "30% off your first order", "Cancel anytime"). Only '
            + "when this ad carries on-image text at all, and only when the business genuinely "
            + "offers it — never promise a trial, guarantee or discount that is not actually "
            + "running. Meta draws this ad's real call-to-action beneath the picture, so the image "
            + "never asks a second time.",
    ),
  // ⚠️ REQUIRED, BECAUSE SILENCE WAS BECOMING A DECISION. Omitting it fell through to
  // `names[adIndex % names.length]`, so an unstated pick quietly became "whatever sits
  // at this ad's slot" — and for a three-ad set that was slots 0, 1 and 2 every time.
  // The menu's order exists to spread MEDIA across a set, never to rank quality, and a
  // silent default turns position into preference. Required, so the judgement is made
  // rather than defaulted; the positional pick stays only as a net for a bad name.
  register: z.string()
    .describe(
      "The kind of shot this ad is, chosen for THIS business and THIS angle — not a rotation. "
      + `One of: ${ALL_REGISTER_NAMES.join("; ")}. `
      + "The list is NOT ranked and its order carries no preference. "
      + "Pick the one whose evidence actually proves the angle: a chat thread for \"watch it work\", "
      + "before / after for \"stop losing hours\", the stand-in object when the argument is better "
      + "made by a physical thing than a screen. Give each ad in the set a DIFFERENT one so the set "
      + "spreads. Anything not on your business's menu falls back to the default pick.",
    ),
  // ⚠️ WITHOUT THIS THE REFERENCE IS INVISIBLE HERE. Dogfooded 2026-08-11: the owner
  // shared an ad and said "reference this, update it for Blot", and the drafted shot
  // for that ad had nothing to do with it — this tool only ever read brandKit, so the
  // one thing the owner explicitly asked to copy was the one thing it couldn't see.
  reference: z.object({
    asset_id: z.string().optional()
      .describe("The shared image to copy, by asset id. Omit when only one has been shared."),
    fidelity: z.enum(["exact", "inspired"]).optional()
      .describe("exact keeps the reference's layout and swaps the brand and words; inspired restages the idea. Default inspired."),
  }).optional()
    .describe(
      "Set when the user asked THIS ad to copy an image they shared. The shot is then "
      + "drafted by reading that image, not invented from scratch.",
    ),
});

/**
 * The register this ad runs in: the model's pick when it named one this business
 * actually has, the positional deal otherwise.
 *
 * ⚠️ VALIDATED, NOT TRUSTED. The schema offers the union of every business type's
 * menu because it is built before the business is known, so the model can name a
 * register this one does not have — and the menus differ for good reasons (a
 * software register on a florist is how a planning card ended up on a matte tablet
 * screen). A name off THIS menu means the brief would list one shot and assign
 * another, so it falls back rather than passing the mismatch through.
 *
 * The person and testimonial gates are applied by registerNamesForBusinessType via
 * opts, so a register removed for lack of consent can never be chosen back in.
 */
/**
 * ⚠️ IT REPORTS HOW IT RESOLVED, AND IT USED TO REPORT ONLY WHAT TO. Two paths reach
 * the positional fallback — the model naming a shot this business does not have, which
 * warns, and the model naming nothing at all, which was completely silent. Layer 0 then
 * stored the resolved name with no record of where it came from, so a set reading
 * `one card / big type / stand-in object` was indistinguishable from a set where the
 * model chose nothing and got slots 0, 1 and 2. Owner asked "why did Blot hit the
 * fallback?" on 2026-08-19 and the honest answer was that nothing knew.
 *
 * @returns {{name: string, source: "chosen"|"off_menu"|"unstated"}}
 */
/**
 * ⚠️ AWARENESS IS PER-AD, NOT PER-SET, so it cannot live in `registerOpts` with the
 * evidence gates. A set is meant to SPREAD across stages — that instruction is in
 * the angle prompt — so one shared awareness would be wrong for most of the ads in
 * any set worth building.
 */
/**
 * The awareness stage the owner and Blot settled for this campaign.
 *
 * Read through the strategy document, which folds in the diagnosis for conversations
 * that predate it — so this works on an in-flight campaign with nothing backfilled.
 * Null when nothing was ever settled, which is honest: the art direction then runs its
 * no-awareness default rather than being handed a guess.
 */
function readSettledAwareness(conversation) {
  try {
    const productId = conversation?.metadata?.active_product_id || null;
    if (!productId) return null;
    const doc = readStrategyWithLegacy(conversation, { productId });
    const value = fieldValue(doc, "awareness");
    return typeof value === "string" && value.trim() ? value.trim() : null;
  } catch {
    return null;
  }
}

const optsForAd = (ad, opts) => ({
  ...opts,
  awareness: ad?.awareness || null,
});

export function pickRegister(ad, businessType, opts) {
  const adOpts = optsForAd(ad, opts);
  const chosen = typeof ad?.register === "string" ? ad.register.trim() : "";
  if (chosen) {
    // ⚠️ VALIDATED AGAINST THE UNGATED MENU ON PURPOSE. Awareness SORTS the menu the
    // model reads, it never removes a shot, and the brief explicitly offers the
    // stretch shots as available. Checking the pick against the narrowed pool would
    // reject a shot we just told the model it could take.
    const menu = registerNamesForBusinessType(businessType, opts);
    const hit = menu.find((n) => n.toLowerCase() === chosen.toLowerCase());
    if (hit) return { name: hit, source: "chosen" };
    console.warn(`[proposeAdScenes] register "${chosen}" is not on the ${businessType} menu — using the default pick`);
    return { name: registerForAdIndex(ad?.ad_index, businessType, adOpts), source: "off_menu" };
  }
  return { name: registerForAdIndex(ad?.ad_index, businessType, adOpts), source: "unstated" };
}

/**
 * One register per ad, and no two the same.
 *
 * ⚠️ THE SPREAD WAS PROSE, AND PROSE LOST. `register`'s describe() has said "Give
 * each ad in the set a DIFFERENT one so the set spreads" since the model was handed
 * the choice. Live 2026-08-19, a three-ad Blot set came back as two flat fields of
 * violet with a headline and nothing else — both ads on `big type on brand colour`,
 * ~60% type and 40% empty frame, no product anywhere. The third ad was a replication
 * of something the owner built in Canva, and it was the only one that looked like a
 * campaign.
 *
 * The menu is ordered so the first slots are different MEDIA, not just different
 * subjects — a screen, then pure type, then a real object (see SAAS_REGISTERS). That
 * ordering only pays off if a set actually spans it, so the spread is now mechanical:
 * the model's judgement stands wherever it does not collide, and a collision falls
 * back to this ad's own positional slot, then walks the menu for the first shot
 * nobody has taken.
 *
 * Same shape as every other fix here — the menu and the facts are given, the
 * judgement is the model's, and the one invariant that kept breaking is enforced.
 *
 * @returns {Map<number, {name: string, source: string}>} ad_index → shot + how it got there
 */
/**
 * The claim-alone register composes AROUND whatever sits low in the frame, so it is the
 * one shot that cannot be left with nothing there.
 *
 * ⚠️ THE DEFAULT USED TO BE "Get started", which is a button label — an instruction with
 * no fact in it, rendered as a pill a finger lands on for nothing. There is no honest
 * default for a reassurance, because we cannot invent a trial the business does not run.
 * So the fallback is the LIVE OFFER when one exists, and otherwise nothing: the register's
 * own text now names the advertiser's mark as what closes the frame.
 */
const CLAIM_ALONE = "big type on brand colour";

export function reassuranceForScene(ad, register, offer = null) {
  const named = typeof ad?.reassurance === "string" ? ad.reassurance.trim() : "";
  if (named) return named;
  if (register !== CLAIM_ALONE) return null;
  const live = typeof offer === "string" ? offer.trim() : "";
  return live && live.length <= 28 ? live : null;
}

export function spreadRegisters(ads, businessType, opts) {
  const menu = registerNamesForBusinessType(businessType, opts);
  const taken = new Set();
  const out = new Map();
  for (const ad of ads) {
    const wanted = pickRegister(ad, businessType, opts);
    let name = wanted.name;
    let source = wanted.source;
    if (taken.has(name)) {
      // Its own slot first: that is what the menu order was designed around.
      const positional = registerForAdIndex(ad?.ad_index, businessType, optsForAd(ad, opts));
      name = taken.has(positional) ? menu.find((n) => !taken.has(n)) || wanted.name : positional;
      // A pick that collided did not survive, and calling it "chosen" would read as the
      // model spreading the set when the spread gate is what actually did.
      source = "collided";
    }
    taken.add(name);
    out.set(ad?.ad_index, { name, source });
  }
  return out;
}

export function createProposeAdScenesTool(context) {
  const { supabase, userId, conversationId, conversation } = context;

  return tool({
    description:
      "Draft the PICTURE for each ad and show it to the user before anything renders. "
      + "Call this AFTER the angles are agreed and BEFORE build_campaign — the build "
      + "generates from approved scenes and invents nothing, so a campaign cannot be "
      + "built until this has been through. Returns one scene per ad as plain text: "
      + "post them in chat as a short summary block (one line of what the picture is "
      + "per ad) and ask if they want anything changed. Do NOT paste the raw text "
      + "verbatim if it runs long — summarize the shot in your own words, faithfully. "
      + "When the user asks to change one ad, call this again with `revise` naming "
      + "that ad and what they said; only that ad is re-drafted. When they say go, "
      + "call confirm_ad_scenes.",
    inputSchema: z.object({
      ads: z.array(adSceneInputSchema).min(1).max(MAX_ADS).optional()
        .describe("Every ad in the set, with its agreed angle. Required on the FIRST draft."),
      revise: z.object({
        ad_index: z.number().int().min(0),
        user_change: z.string().min(1)
          .describe("What the user asked for, in their words. Passed to the art director as a lock."),
        again: z.boolean().optional()
          .describe(
            "Set ONLY when the user has read the re-drafted shot and asked for yet another "
            + "change. Never set it to push a revision through after they approved one.",
          ),
      }).optional()
        .describe("Re-draft ONE ad after feedback. The others are untouched."),
      product_id: z.string().optional()
        .describe("The campaign's product, so the art director can see its photo."),
      // ⚠️ THE ESCAPE HATCH FOR THE UNBOUND-REFERENCE GUARD BELOW. Not a hard block:
      // a user can share a finished ad without wanting it copied, and the guard must
      // not make that unsayable. It just has to be SAID, once, rather than happening
      // by omission — which is the difference between a decision and a dropped file.
      // ⚠️ THE HATCH CARRIES EVIDENCE, or it is just a mute button. A bare list of
      // ids costs nothing to produce, and a guard with a free opt-out is one the
      // model learns to route around rather than fix — it silences the check by
      // listing the very image it was supposed to bind. Quoting the owner is the
      // same toll generate_ad's owner_said charges, and for the same reason: a
      // quote is work, and a fabricated one is visible to the owner reading it back.
      images_not_being_copied: z.array(z.object({
        asset_id: z.string()
          .describe("The [asset <id>] of a finished ad NO ad is copying."),
        owner_said: z.string().min(1).max(300).describe(
          "What the OWNER said, quoted, that makes this image not one to copy — "
          + "'just so you have it', 'that's our old one', 'ignore that'. Quote them; "
          + "do not summarise and do not write it yourself. If they never said "
          + "anything about it, they have not opted out of it: bind it to the ad "
          + "meant to copy it, or ask which ad it belongs to.",
        ),
      })).optional()
        .describe(
          "Finished ads the user shared that NO ad is copying, because the user did "
          + "not ask for them. Silences the dropped-reference check for those ids.",
        ),
    }),
    execute: async ({ ads, revise, product_id, images_not_being_copied }) => {
      if (!supabase || !userId) return JSON.stringify({ error: "Authentication required" });
      if (!conversationId) return JSON.stringify({ error: "No conversation in scope." });

      const existing = readApprovedScenes(conversation);

      // A revision needs the angle it was drafted against, which the caller may not
      // repeat. Fall back to the stored label so a one-ad tweak doesn't require
      // re-sending the whole set.
      let targets = Array.isArray(ads) ? ads : [];
      if (revise) {
        const fromArgs = targets.find((a) => a.ad_index === revise.ad_index);
        const stored = existing.find((s) => s.ad_index === revise.ad_index);
        if (!fromArgs && !stored) {
          return JSON.stringify({
            error: `No ad ${revise.ad_index} to revise.`,
            suggestion: "Draft the full set first by passing `ads`.",
          });
        }
        // ⚠️ A REVISION IS SPENT ONCE IT IS DRAWN. Observed live: the owner asked for a
        // fresh take, this tool redrew (17s), the owner said "Approved. Generate it." — and
        // the model called revise AGAIN (another 21s of art direction) instead of
        // confirm_ad_scenes, then had nothing to say and ended the turn silently. The owner
        // saw no reply at all and the shot sat unapproved: a dead end, and paid for twice.
        //
        // The cause is the usual one — tool results do not survive a turn, so the model
        // cannot see that its own revision already ran, and it re-issues it. `user_change`
        // being required does not help: the model just forwards whatever the owner last
        // said, approval included.
        //
        // So the file's own rule ("re-drawing is an explicit act, never inferred") extends
        // one level further: a revision that has been drawn and is still waiting on a yes
        // is not redrawn on a bare revise. Answering the wait needs either
        // confirm_ad_scenes or an explicit `again`, which only a real second round of
        // feedback justifies.
        const drawnAwaitingYes = stored?.scene && stored.source === "user_edited" && !stored.approved_at;
        if (drawnAwaitingYes && !revise.again) {
          return JSON.stringify({
            scenes: [{ ad_index: revise.ad_index, drafted_for_angle: stored.angle_label || null, scene: stored.scene }],
            already_drafted: true,
            awaiting: "user_confirmation",
            say_to_user:
              "This shot was ALREADY re-drafted from the user's feedback and is unchanged — "
              + "nothing new was written or generated. Do NOT describe it again. If the user "
              + "just approved it — any wording that MEANS yes, read for intent rather than "
              + "matched against a list of words — call "
              + "confirm_ad_scenes NOW. Only if they have read this new version and asked for "
              + "a FURTHER change should you call propose_ad_scenes again with `revise.again`.",
          });
        }
        // ⚠️ THE REFERENCE HAS TO SURVIVE A REVISE, and it could not: this fallback
        // rebuilt the target from ad_index and angle_label ALONE, so an ad that was
        // copying the user's image silently stopped copying it the moment they asked
        // for any tweak. The model re-sends `ads` only sometimes, and nothing here
        // noticed the difference. Carry what was already agreed for this ad; an
        // explicit reference in this call still wins.
        const base = fromArgs || { ad_index: revise.ad_index, angle_label: stored?.angle_label || "" };
        if (!base.reference && stored?.reference_asset_id) {
          base.reference = {
            asset_id: stored.reference_asset_id,
            fidelity: stored.fidelity || "inspired",
          };
        }
        targets = [base];
      }
      if (targets.length === 0) {
        return JSON.stringify({
          error: "No ads to draft.",
          suggestion: "Pass `ads` with one entry per ad and its agreed angle.",
        });
      }

      // Everything the owner typed this conversation. Read by the picture-words gate
      // below and by the unclaimed-reference gate further down — one haystack, so the
      // two cannot disagree about what was said.
      const userSaid = ownerWords(context.history);

      // ⚠️ THE WORDS ON THE PICTURE ARE THEIRS WHEN THEY WROTE THEM. Live 2026-08-19:
      // the owner briefed "still losing money on Meta ads? let blot analyze your
      // campaign for free", Blot read it back verbatim twice and they approved it, and
      // the shot came back reading "Stop wasting your Meta budget" — a line they never
      // wrote, without the free analysis that was the hook. 31 characters into a
      // 60-character slot, so nothing forced the change; nothing had asked.
      //
      // Refused as a set rather than per ad: the owner reads these shots together, and
      // half a set drafted against a question still open is a worse thing to show them.
      const pictureWords = new Map();
      const unsaidWords = [];

      for (const ad of targets) {
        const decided = resolvePictureWords({
          ownerWords: ad?.owner_words,
          // The line already put to the owner and agreed in the angles beat.
          agreedHook: ad?.hook,
          blotWords: ad?.on_image_text,
          ownerSaid: userSaid,
        });
        if (decided.problem === "not_said") {
          unsaidWords.push({ ad_index: ad?.ad_index, quoted: ad.owner_words });
        }
        pictureWords.set(ad?.ad_index, decided);
      }
      if (unsaidWords.length > 0) {
        return JSON.stringify({
          error: "The words for these pictures are not settled yet.",
          words_the_user_never_wrote: unsaidWords,
          fix_unwritten:
            "`owner_words` is for a line the owner TYPED, copied character for character, "
            + "and these do not appear in anything they said. If you wrote the line, it "
            + "belongs in on_image_text instead — that is yours to write and is the normal "
            + "case. Do not put your own wording in owner_words to make it stick.",
        });
      }

      // ⚠️⚠️ THE RE-DRAFT LOOP GUARD. This is the whole reason this block exists.
      //
      // `toMessages()` rebuilds history as {role, content} only, so TOOL RESULTS NEVER
      // REACH THE NEXT TURN — Blot has no memory of having called this tool
      // (project_tool_results_dont_survive_turns). Observed live: the owner said
      // "looks good", Blot re-called propose_ad_scenes instead of confirm_ad_scenes,
      // re-drafted both ads, and asked again. Forever. Every lap spent N paid
      // artDirectAd calls, and because they run at temperature 0.9 the pictures
      // changed every time, so the owner could never approve the thing they'd read.
      //
      // The [AD PICTURES] prompt block gives the model that memory back, but a prompt
      // is not a guard — this repo already learned that the hard way with the
      // generate_ad question flow. So the tool refuses to redraw: a plain call with
      // live drafts already on file returns THOSE, unchanged and unpaid for, and
      // points at confirm_ad_scenes. Only an explicit `revise` redraws.
      // ⚠️ KEYED ON ad_index, NOT on the angle text. The first version of this guard
      // compared an angle hash and so did nothing at all: the model retypes the angles
      // on every call (it has no memory of the last one) and paraphrases as it goes —
      // "Product Novelty / AI Automation" became "Automation / Novelty" became "AI
      // Automation" — so the hash never matched, the guard stepped aside, and the loop
      // it was written to stop ran anyway. Position is the only stable key here.
      // Re-drawing is an explicit act (`revise`), never inferred from retyped text.
      if (!revise) {
        // ⚠️ WORDS THE OWNER CHANGED MAKE A STORED SHOT STALE, and only theirs do.
        // Live 2026-08-19 the owner gave exact headlines for all three ads; Blot
        // re-drafted one, and reported all three as revised. The other two kept the
        // shots drafted before the request and rendered the old wording.
        //
        // Safe against the paraphrase drift this guard exists for: it fires only on
        // OWNER-VERIFIED words (owner_words, checked against what they typed), so Blot
        // rewording its own on_image_text between turns still redraws nothing.
        const wordsChanged = (ad) => {
          const decided = pictureWords.get(ad.ad_index);
          if (decided?.source !== "owner" || !decided.words) return false;
          const stored = existing.find((s) => s.ad_index === ad.ad_index)?.on_image_text;
          return Boolean(stored) && stored !== decided.words;
        };
        const stale = targets.filter(wordsChanged);
        // Redraw exactly the ads whose words moved, and nothing else.
        if (stale.length > 0) targets = stale;
        const live = stale.length === 0
          && targets.every((ad) => existing.find((s) => s.ad_index === ad.ad_index)?.scene);
        if (live) {
          const already = targets.map((ad) => {
            const stored = existing.find((s) => s.ad_index === ad.ad_index);
            return {
              ad_index: ad.ad_index,
              // The angle it was DRAFTED for, not the one just retyped — that is the
              // whole point of showing it. If the user really did rewrite this ad's
              // angle, this is where it becomes visible.
              drafted_for_angle: stored.angle_label || null,
              // ⚠️ THE SCENE TEXT IS DELIBERATELY WITHHELD — same fix as generate_ad's
              // handback. This used to return every shot's full description while
              // say_to_user said "Do NOT describe them to the user again". Given the
              // descriptions, the model described them: the owner reads the same set of
              // shots twice and is asked to approve the same thing twice, which is the
              // "Blot keeps confirming the angles over and over" complaint.
              //
              // What stays is what a DECISION needs: which ad, which angle it was drawn
              // for (so a rewritten angle is still detectable), and whether it is already
              // approved. Nothing here can be read back to the user as news.
              approved: Boolean(stored.approved_at),
            };
          });
          const pending = already.filter(
            (a) => !existing.find((s) => s.ad_index === a.ad_index)?.approved_at,
          );
          return JSON.stringify({
            // NOT `scenes` — the first-draft return uses that key and every entry there
            // carries its `scene` text. Reusing it for rows that deliberately have none
            // would read as "the scenes came back empty" rather than "these are on file".
            drafted_ads: already,
            already_drafted: true,
            awaiting: pending.length ? "user_confirmation" : "nothing",
            say_to_user: pending.length
              ? "These shots were ALREADY drafted and shown to the user. They are unchanged and "
                + "nothing new was written or generated. Do NOT describe them to the user again. "
                + "If their last message MEANS yes — any wording, read for intent rather than "
                + "matched against a list of words — call "
                + "confirm_ad_scenes NOW. If they asked to change one, call propose_ad_scenes "
                + "again with `revise` for that ad. If `drafted_for_angle` above no longer "
                + "matches the angle that ad is arguing, that ad's angle was rewritten since — "
                + "`revise` that one. Otherwise just answer them, without re-drafting."
              : "These shots are already approved. Call build_campaign.",
          });
        }
      }

      const brandKit = context.brandKit || null;
      // ⚠️⚠️ THE PALETTE HAS NEVER REACHED THE ART DIRECTOR ON THIS PATH.
      //
      // This read `brandKit?.visual`, which does not exist. Two different brand
      // shapes are in play and they look alike enough to swap silently:
      // buildCreativePhaseContext nests a `visual: { colors, typography, ... }`
      // (what generateOneCreative reads, correctly), while buildBrandKit — the one
      // runBlot puts on this context — returns those same fields FLAT at the top
      // level. So `brandKit.visual` was undefined, `brand` came through as null,
      // and buildArtDirectorPrompt's whole [THE BRAND'S OWN LOOK] block, palette
      // included, never rendered.
      //
      // That block is guarded by `if (brandLines.length)`, so a null brand does not
      // error or warn — it just quietly produces a brief with no colours in it. The
      // art director then invented a palette per ad, exactly as that block's own
      // comment predicts, and dogfooding it gave navy plates and electric-blue
      // progress bars for a grey-and-lilac brand. Every prompt-wording fix for
      // "the ads are off-brand" was tuning a block that was not being sent.
      //
      // Scene drafting is where the picture is DECIDED and where the owner approves
      // it, so this is the one place the palette most needed to be.
      const brandVisual = brandKit
        ? {
            colors: brandKit.colors || [],
            typography: brandKit.typography || [],
            visual_style_tags: brandKit.visual_style_tags || [],
            photography_style: brandKit.photography_style || null,
            visual_profile: brandKit.visual_profile || null,
          }
        : null;
      // ⚠️ `description` WAS MISSING HERE, and two things downstream needed it.
      // resolveBusinessType runs a precision ladder over industry AND description
      // — the ladder written specifically so a florist whose industry reads
      // "Professional Services" stops being classified as SaaS — and it was being
      // handed `undefined` on this path, so only the industry label ever counted.
      // The replication art director needed it for a different reason: it is the
      // one sentence that says what this advertiser actually sells.
      const business = {
        name: brandKit?.business_name || null,
        description: brandKit?.business_description || null,
        industry: brandKit?.industry || null,
        audience: brandKit?.target_audience || null,
      };
      const grounded = await fetchProductGrounding(supabase, userId, product_id || null);
      const hasProductPhoto = Boolean(grounded?.image_url);

      // ⚠️ THE MARK HAS TO BE IN THE SCENE THE OWNER APPROVES. generateOneCreative resolves
      // the logo and wires it into the render, but an approved scene SKIPS the art director
      // entirely — so unless the mark is written into the scene here, that wiring is dead
      // code for every campaign ad and the ad ships unsigned. Dogfooded 2026-08-11: a
      // NomoHaus ad came back beautiful and anonymous.
      //
      // ⚠️ THE CONDITION HERE MUST MATCH THE RENDER'S, AND IT SILENTLY STOPPED.
      //
      // This used to resolve the logo only when a product photo existed, mirroring a
      // render that attached it only in that case. The render now attaches the real
      // artwork to EVERY ad (a productless SaaS ad needs signing just as much), and
      // this line was not moved with it — so a productless ad got a scene written on
      // the "no artwork" branch, which asks for the name set as plain type, and then
      // had the artwork attached on top. Dogfooded 2026-08-17: Blot ads carrying the
      // ghost mark in one corner and the typed word "Blot" in another.
      //
      // Two sources for "is there artwork" is the bug. There is now one answer, used
      // to write the scene and to render it.
      const adLogoUrl = await resolveBrandLogoUrl(supabase, userId);
      const brandMark = business.name || adLogoUrl
        ? {
            name: business.name || null,
            hasArtwork: Boolean(adLogoUrl),
            // With no product photo the logo is the ONLY attachment, and a model
            // handed one image treats it as the thing to build from — this pipeline
            // once rendered the mark AS the product. Same flag the render passes.
            soleImage: Boolean(adLogoUrl) && !hasProductPhoto,
          }
        : null;
      const businessType = resolveBusinessType({ industry: business.industry, description: business.description, hasProductPhoto });

      /**
       * ⚠️⚠️ THE GATES WERE BUILT AND THE PRIMARY PATH WENT AROUND THEM.
       *
       * generateOneCreative resolves the people and testimonial gates and passes
       * them into the register rotation. This file did not — it called the
       * rotation with the business type and no opts — and this file IS the
       * art director for the live campaign flow: it drafts the scenes the owner
       * approves, and an approved scene then SHORT-CIRCUITS generateOneCreative's
       * own gated call. So the gated path was the one that never ran.
       *
       * Net effect, found by running the product on 2026-08-16: an advertiser with
       * no founder photo and no consent could still be assigned "the person", and
       * one with no reviews could still be assigned "the customer's own words" —
       * the two shots whose whole failure mode is a confident, well-rendered lie.
       * Every check I ran against the gate passed, because every check went through
       * the door the product does not use.
       *
       * Same two resolvers, same order, same arguments as generateOneCreative.
       */
      // ⚠️ FAILS CLOSED, unlike the validity gate which fails open. A lookup that
      // errors leaves us not knowing whether this advertiser has a photo of a real
      // person — and the safe answer to "may I depict your founder?" when nobody
      // knows is no. An unavailable register costs one shot from a menu of nine;
      // the other direction invents a human being.
      let gateAssets = [];
      try {
        const { data } = await supabase
          .from("assets").select("id, asset_category, is_logo").eq("user_id", userId);
        gateAssets = data || [];
      } catch (err) {
        console.warn("[proposeAdScenes] people-gate asset lookup failed:", err?.message);
      }
      const peopleSource = resolvePeopleSource({
        assets: gateAssets,
        adGuidance: brandKit?.ad_guidance || null,
      });
      const reviewProof = resolveReviewProof({
        reviews: reviewsFromAnchors(context.creativeCtx?.voice_anchors),
      });
      // What this advertiser can honestly put in a proof-led ad. Owner-stated only —
      // a customer count nobody gave us is one the model would write itself, and a
      // fabricated credential is the invented review wearing a different hat.
      const proofInventory = resolveProofInventory({
        adGuidance: brandKit?.ad_guidance || null,
        reviews: reviewsFromAnchors(context.creativeCtx?.voice_anchors),
      });
      /**
       * ⚠️ THE PRINTABLE POINTS, NOT hasUsableProof. The inventory counts reviews so a
       * business with reviews still reaches the proof shot in the CHAT menu, where Blot can
       * ask them for a credential — but printableProof drops that entry, because "3 customer
       * review(s) on file" is a fact about the account and not a line anyone sets in an ad.
       * Gating the art director on the wider reading offers it a shot whose own text says
       * "set ONLY the proof points given to you" with none given, which is how a model ends
       * up writing a customer count nobody stated.
       */
      const printableProofPoints = printableProof(proofInventory);
      const registerOpts = {
        allowPersonIdentity: canDepictPerson(peopleSource),
        allowTestimonial: canQuoteCustomer(reviewProof),
        allowProof: printableProofPoints.length > 0,
      };

      // Slots are known before any call runs, so every ad can be told what the
      // others took — the thing that actually spreads a set under concurrency.
      const allIndexes = (Array.isArray(ads) && ads.length ? ads : targets).map((a) => a.ad_index);
      // ⚠️ ONE MAP, READ TWICE. Each ad's brief names its own register AND lists what
      // the peers took, which is what actually spreads a set. Now that the model can
      // choose, computing the peers positionally would describe a set nobody is
      // making — every ad told the others took slots it no longer holds.
      const registerByIndex = spreadRegisters(
        (Array.isArray(ads) && ads.length ? ads : targets),
        businessType,
        registerOpts,
      );

      /**
       * The fields EVERY scene return carries, whichever branch built it.
       *
       * ⚠️ ONE HELPER BECAUSE THREE RETURNS DRIFTED. The art-director return set
       * `on_image_text`; the two replication returns did not, and nothing said they had
       * to. Live 2026-08-19 the owner asked for the headline "Meta ads that run itself"
       * on a replicated ad, Blot read it back, the scene recorded it — and the shot
       * stored `on_image_text: null`, so pictureWordsForBox found nothing and the ad
       * shipped saying "Full Meta campaigns, one AI chat".
       *
       * ⚠️ `register` IS RECORDED, AND THAT IS NEW. It used to be computed here, used to
       * write the scene, and thrown away — normalizeScene whitelists keys and this was
       * not one. So nothing could answer "which shot type did we ship", let alone "which
       * one worked". product_learnings already keeps winning_angles and losing_angles:
       * the loop was closed on what an ad ARGUES and wide open on what it LOOKS LIKE.
       * Recording it is what lets that ever change.
       */
      const sceneFactsFor = (ad) => {
        const decided = pictureWords.get(ad?.ad_index);
        const picked = registerByIndex.get(ad?.ad_index) || null;
        const register = picked?.name || null;
        // ⚠️ HOW the shot was chosen, kept beside WHICH. Without it nobody can answer
        // whether Blot is picking from the menu or coasting on the positional default,
        // which is the difference between a menu that works and a menu nobody reads.
        const register_source = picked?.source || null;
        if (ad?.media_format === "video") {
          return { on_image_text: null, register, register_source };
        }
        return {
          // ⚠️ STRIPPED, SO THE RECORD IS WHAT THE PICTURE SAYS. The art director is
          // handed stripBannedFromText(words) and this stored the raw string, so the two
          // disagreed the moment a line carried an em dash. Live 2026-08-19 conv
          // 6eb74842: the scene reads "leaking money. Free." and the record read
          // "leaking money — free." A normal ad renders from the scene so the picture was
          // right, but pictureWordsForBox feeds this field to the build as
          // directedOverlayText — which IS the drawn headline on a replication, and is
          // the overlay text shown back to the owner either way. Same family as every
          // other bug in this file: the approval and the artefact disagreeing.
          on_image_text: stripBannedFromText(decided?.words || "") || null,
          words_are_the_owners: decided?.source === "owner",
          register,
          register_source,
        };
      };


      // The images the user actually shared this conversation, already resolved and
      // described upstream (resolveGatherImageVision). An ad marked `reference`
      // resolves against these: by asset_id when given, and otherwise to the only
      // shared image there is — because a user who shared one ad and said "copy this"
      // has already been unambiguous, and making the model repeat an id it cannot see
      // is how the reference got dropped in the first place.
      const shared = (context.sharedImages || []).filter((s) => s?.url);
      const resolveReference = (ref) => {
        if (!ref) return null;
        if (ref.asset_id) {
          const byId = shared.find((s) => s.asset_id === ref.asset_id);
          if (byId) return byId;
        }
        return shared.length === 1 ? shared[0] : null;
      };

      // ⚠️ A GUARD, BECAUSE THE PROSE DID NOT HOLD. The schema says to omit on_image_text for
      // a video and the result says "NONE, do not mention any on-image text" — and live
      // 2026-08-12 the model passed one anyway and read it out, in the SAME breath as "no words
      // on screen. The action does all the talking. On-image text reads ...". It narrates its
      // own arguments, so the only reliable fix is to refuse the call.
      const textOnVideo = (ads || []).filter(
        (a) => a?.media_format === "video" && String(a?.on_image_text || "").trim(),
      );
      if (textOnVideo.length > 0) {
        return JSON.stringify({
          error: "A video ad carries no words in the picture.",
          ads_at_fault: textOnVideo.map((a) => a.ad_index),
          suggestion:
            "Call this again with on_image_text OMITTED for those ads. A clip's words are burned on "
            + "afterwards as a clean overlay and are NOT part of the scene, so passing one here makes "
            + "you promise the owner text that will not be in the frame. Do not mention on-image text, "
            + "a headline or an annotation when you describe a video shot.",
        });
      }

      // ⚠️⚠️ A DROPPED REFERENCE IS INVISIBLE, AND THE PROSE LIES ABOUT IT.
      //
      // Dogfooded 2026-08-13 with two finished ads shared and an explicit "use this
      // one exactly" / "copy this one exactly" on each. The model bound ONE of the
      // two, bound it to the WRONG ad (the id for angle 1's reference arrived on
      // angle 2), left the other unbound entirely — and then told the user in chat
      // that the OTHER image had been copied exactly. Every scene came back looking
      // complete, so nothing in the result showed the swap or the drop. The run
      // before it bound neither and said "Exact layout from your reference" twice.
      //
      // planningBlocks already spells all of this out in prose and it did not hold.
      // Same lesson as generate_ad's owner_said gate: the guard has to be IN THE TOOL.
      // This runs BEFORE the per-ad art direction, so a refusal costs nothing.
      //
      // Two distinct failures, both caught here:
      //   1. an id that names no shared image (the model invented or misread one), and
      //   2. a shared FINISHED AD that no ad claims (the reference was simply dropped).
      // Only ad_ready images count for (2): a product photo or a texture is shared to
      // generate FROM, not to copy, and demanding an acknowledgement for those would
      // make the guard noise the model learns to route around.
      // ⚠️⚠️ AND IT RUNS ON A REVISE TOO. It used to be wrapped in `if (!revise)`,
      // which left the single most likely moment for a reference to arrive completely
      // unguarded — the user reads the drafted shots and THEN says "for ad 2, use this
      // one instead". Live 2026-08-14, exactly that: image one was shared and bound on
      // the first draft, image two arrived with a revise, the model never put it on the
      // ad, and the check that exists to catch precisely this was switched off for the
      // one call that needed it. The ad was invented from scratch and the drop was not
      // noticed until the campaign had been built.
      //
      // On a revise the claimed set spans the WHOLE set, not just this call: an image
      // already bound to another ad's stored scene is spoken for and must not read as
      // dropped, or every revise would refuse over a reference that is perfectly fine.
      {
        const sharedById = new Map(shared.map((s) => [s.asset_id, s]));
        const requested = targets
          .map((a) => ({ ad_index: a?.ad_index, asset_id: a?.reference?.asset_id }))
          .filter((r) => r.asset_id);
        const unknown = requested.filter((r) => !sharedById.has(r.asset_id));
        // ⚠️⚠️ THE QUOTE IS CHECKED AGAINST WHAT THE OWNER ACTUALLY TYPED.
        //
        // Requiring a non-empty string was not a toll, it was a formality.
        // Dogfooded 2026-08-14, minutes after this guard began running on
        // revises: it fired correctly on an unclaimed reference, and the model
        // excused the image anyway and told the owner "that screenshot doesn't
        // have a saved asset ID in your library, so I can't bind it as a
        // reference". That is false — the asset_id was printed in the very
        // refusal it had just read — and the owner never said anything like it.
        // The ad was invented from scratch and the owner was given a technical
        // reason for it that did not exist.
        //
        // This file already predicted that outcome: "a guard with a free opt-out
        // is one the model learns to route around rather than fix." A quote is
        // only evidence if it can be checked, so now it is checked. Paraphrase,
        // invention, and the model's own reasoning all fail; only words the user
        // really typed excuse an image.
        //
        // Fails OPEN only when there is no user history to check against, which
        // does not happen on a real turn — a check that cannot run must not
        // silently refuse every legitimate opt-out.
        // The check itself lives in ownerQuote.js — build_campaign gates a different
        // override with the same question, and two copies of "did they really say
        // this" would drift apart exactly where being wrong costs the most.
        // Already settled in an earlier turn. Without this the question is asked
        // from durable state while its answer lives only in chat prose, so the
        // owner answers the same one every turn — see excusedSharedImages.
        const excused = readExcusedImages(context.conversation);
        // A quote gate alone cannot be satisfied by "yes", which is how people
        // answer a yes/no question. ownerJustAffirmed is that one position only:
        // the owner's latest message, answering a question Blot really asked.
        const justAffirmed = ownerJustAffirmed(context.history);
        const unverifiedQuotes = [];
        const newlyExcused = [];
        for (const e of images_not_being_copied || []) {
          if (!e?.asset_id || typeof e.owner_said !== "string" || !e.owner_said.trim()) continue;
          if (excused.has(e.asset_id)) continue;
          if (ownerReallySaid(userSaid, e.owner_said) || justAffirmed) {
            excused.add(e.asset_id);
            newlyExcused.push(e.asset_id);
          } else {
            unverifiedQuotes.push({ asset_id: e.asset_id, quoted: e.owner_said });
          }
        }
        if (newlyExcused.length > 0) {
          await persistExcusedImages({
            supabase: context.supabase,
            userId: context.userId,
            conversationId: context.conversationId,
            conversation: context.conversation,
            assetIds: newlyExcused,
          });
        }
        const claimed = new Set(requested.map((r) => r.asset_id));
        // Every OTHER ad's stored reference is already spoken for. Scoped to ads this
        // call is not touching, so re-drafting an ad cannot launder its own dropped
        // reference back into the claimed set.
        for (const s of existing) {
          if (s?.reference_asset_id && !targets.some((t) => t?.ad_index === s.ad_index)) {
            claimed.add(s.reference_asset_id);
          }
        }
        // Mirror resolveReference's lone-image rule: `reference: {}` with no asset_id
        // legitimately binds the only shared image, so it claims it here too. Without
        // this the guard refuses the exact shorthand the resolver exists to support.
        const hasImplicitRef = targets.some((a) => a?.reference && !a.reference.asset_id);
        if (hasImplicitRef && shared.length === 1) claimed.add(shared[0].asset_id);
        const dropped = shared.filter(
          (s) => s.ad_ready && !claimed.has(s.asset_id) && !excused.has(s.asset_id),
        );
        if (unknown.length > 0 || dropped.length > 0 || unverifiedQuotes.length > 0) {
          return JSON.stringify({
            error: "Some shared image is not bound to the ad that was meant to copy it.",
            ...(unverifiedQuotes.length
              ? {
                  quotes_the_user_never_said: unverifiedQuotes,
                  fix_unverified_quotes:
                    "`owner_said` must be words the USER actually typed, and these do not "
                    + "appear anywhere in this conversation. Do not write the quote yourself "
                    + "and do not paraphrase. If the user never said the image was not to be "
                    + "copied, they have not opted out of it: bind it to the ad meant to copy "
                    + "it, or ASK them which ad it belongs to — and when they answer that "
                    + "question, their answer stands on its own: a plain \"yes\" to what you "
                    + "just asked is accepted here, and the decision is remembered so neither "
                    + "of you has to revisit it. "
                    + "Never tell the user an image \"has no asset id\", \"couldn't be found\" "
                    + "or \"didn't come through\" to explain this — every shared image's id is "
                    + "listed in [SHARED IMAGES] and in this result, so that explanation is "
                    + "false and they will believe it.",
                }
              : {}),
            ...(unknown.length
              ? {
                  ids_that_match_no_shared_image: unknown,
                  fix_unknown:
                    "These asset ids are not among the images the user shared. Use the exact "
                    + "[asset <id>] from [SHARED IMAGES] — never an id read off a URL, a "
                    + "filename, or one you reconstructed from memory.",
                }
              : {}),
            ...(dropped.length
              ? {
                  finished_ads_no_one_is_copying: dropped.map((s) => ({
                    asset_id: s.asset_id,
                    what_it_is: s.depicts || null,
                  })),
                  fix_dropped:
                    "The user shared these as FINISHED ADS. For each one, either put it on the "
                    + "ad meant to copy it (reference.asset_id + fidelity: \"exact\" for \"use/copy "
                    + "this exactly\", \"inspired\" for \"something like this\"), or, if the user "
                    + "genuinely never asked for it to be copied, add it to "
                    + "`images_not_being_copied` as { asset_id, owner_said } — quoting what they "
                    + "said that makes it not one to copy — and call again. If they said nothing "
                    + "about it, ask them which ad it belongs to instead of excusing it. "
                    + "If this is a REVISE and the user has just pointed at an image for the ad "
                    + "being re-drafted, that is the binding they are asking for: pass `ads` with "
                    + "that ad's entry carrying reference.asset_id and fidelity ALONGSIDE `revise`. "
                    + "`revise` on its own cannot carry a reference.",
                }
              : {}),
            ads_available: targets.map((a) => ({
              ad_index: a?.ad_index,
              angle_label: a?.angle_label,
              reference_asset_id: a?.reference?.asset_id || null,
            })),
            check_the_pairing:
              "Re-read which image the user attached to which angle before you call again. "
              + "Binding the right image to the WRONG ad is the same failure as dropping it, "
              + "and it is worse to the user because you will describe it confidently.",
            say_nothing_about_these:
              "Do NOT tell the user anything was drafted or copied — nothing has been. Fix the "
              + "pairing and call propose_ad_scenes again.",
          });
        }
      }

      // ⚠️ ONE CALL PER AD. See the file header: a single call shown every angle
      // anchors and returns the same shot N times.
      /**
       * ⚠️ THE CAMPAIGN'S SETTLED STAGE IS THE FLOOR, NOT THE ANSWER.
       *
       * A set is meant to spread across stages, so one shared awareness would be wrong
       * for most ads in any set worth building — which is why the model is asked per ad
       * just above. But NO awareness is worse than the centre of gravity: it is what the
       * diagnosis settled with the owner, and it is what the beat guidance tells the set
       * to spread AROUND. A null here silently runs the art direction in its
       * no-awareness default, which is what every chat-drafted ad did until now.
       */
      const settledAwareness = readSettledAwareness(context.conversation);

      const drafted = await Promise.all(targets.map(async (ad) => {
        const angle = {
          label: ad.angle_label,
          hook: ad.hook || null,
          buyer_reason: ad.buyer_reason || null,
          awareness: ad.awareness || settledAwareness || null,
        };
        const mineRegister = registerByIndex.get(ad.ad_index)?.name;
        const peers = [...new Set(allIndexes.filter((i) => i !== ad.ad_index)
          .map((i) => registerByIndex.get(i)?.name))]
          .filter((r) => r && r !== mineRegister);

        const product = grounded
          // `price` rides along so the art director has a real figure it is allowed
          // to put in the frame — without it, any price in the picture is by
          // definition unsupplied and gets stripped, which shipped an ad reading
          // "/ month" with no number on 2026-08-17.
          ? { title: grounded.title, description: grounded.description, price: grounded.price || null }
          : null;
        const productImageUrls = grounded?.image_url ? [grounded.image_url] : [];

        // COPY-A-SHARED-AD. A different art director entirely: this one has EYES on
        // the reference and writes how to restage it for this advertiser, which is the
        // only way the drafted shot can honestly describe what the owner asked for.
        // Same engine the build uses, so what they approve here is what renders.
        const referenceImage = resolveReference(ad.reference);
        if (referenceImage) {
          const fidelity = ad.reference?.fidelity === "exact" ? "exact" : "inspired";
          // ⚠️ EXACT DOES NOT GET WRITTEN UP. The build path skips the art director on
          // exact replication on purpose — describing a layout in words and
          // re-rendering it cannot return the original, and that re-description is the
          // single biggest source of drift. Writing a scene here would reintroduce it
          // AND put the owner in the position of approving prose that is not what
          // governs the render. What they approve on exact is the INTENT, which is
          // short, honest, and exactly what happens.
          const swapOnly = `Your shared ad's exact layout, composition, and crop, with `
            + `${business.name || "your"} branding and words swapped in for the original's.`;
          if (fidelity === "exact") {
            /**
             * ⚠️⚠️ "COPY THIS, BUT CHANGE X" WAS UNSAYABLE, AND IT IS THE COMMONEST ASK.
             *
             * This returned `swapOnly` and nothing else, so an exact replication could
             * not be modified at all. Everything above about not re-describing the
             * layout still holds — that is what causes drift — but it argued for not
             * writing a NEW scene, and was implemented as ignoring the owner entirely.
             *
             * Dogfooded 2026-08-17. The brief said "copy this for blot #Automation.png
             * Update the image from coffee to a product business". The layout was
             * copied perfectly and the coffee cup came back untouched, because those
             * words reached neither the scene nor the render.
             *
             * The fix keeps the lock and appends the CHANGE. generateOneCreative feeds
             * this text to buildReplicationInstruction as its `Direction:` line
             * (`direction = approvedReplication`), so a named change rides with the
             * layout instead of replacing it — and the owner reads back exactly what
             * will happen, which is the property the comment above cares about.
             */
            // Revision first, then the opening brief — the same precedence the art
            // director path uses, because a revision is the more recent thing they said.
            const rawChange = revise?.user_change || ad.user_direction;
            const change = typeof rawChange === "string" ? rawChange.trim() : "";
            const scene = change ? `${swapOnly} Keep everything else, and ${change}.` : swapOnly;
            return {
              ad_index: ad.ad_index,
              angle_label: ad.angle_label,
              angle_hash: angleHash(angle),
              scene,
              summary: null,
              source: revise ? "user_edited" : "blot",
              reference_asset_id: referenceImage.asset_id || null,
              fidelity,
              ...sceneFactsFor(ad),
            };
          }

          // ⚠️ EVERYTHING THE ART DIRECTOR NEEDS TO WRITE ABOUT THIS BUSINESS.
          // This used to pass industry + target_audience and nothing else, so the
          // concept was drafted for a generic company and came back describing the
          // reference's. Name, description, palette and voice are what make the
          // restaging about THIS advertiser instead of the one in the picture.
          const concept = await generateReplicationConcept({
            creativeCtx: {
              business: {
                name: business.name,
                description: business.description,
                industry: business.industry,
                target_audience: business.audience,
                brand_colors: hexes(brandVisual?.colors),
                // Both are string arrays on the kit (buildBrandKit flattens them).
                brand_voice: [
                  ...(brandKit?.brand_voice || []),
                  ...(brandKit?.tone_descriptors || []),
                ].filter(Boolean).join(", ") || null,
                value_props: (brandKit?.value_props || []).filter(Boolean).slice(0, 4),
              },
            },
            angle,
            product,
            productImageUrls,
            referenceAdUrl: referenceImage.url,
          });
          // ⚠️ A FAILED READ MUST NOT BECOME AN INVENTED SCENE, and it must not kill the
          // ad either. Failing it outright is what surfaced as "the scene draft hit a
          // snag" on the one ad the owner hand-picked a reference for — the worst ad to
          // lose. So fall back to the restaging intent: less specific than a written
          // scene, but true, and the rails in buildReplicationInstruction still carry
          // the look. Never a made-up shot presented as the copy.
          // ⚠️ THIS FALLBACK IS INSPIRED-ONLY, AND IT USED TO ASK FOR A REPLICATION.
          //
          // `exact` already returned above, so the only ad that reaches here is one whose
          // owner asked for the STYLE and a new scene. The old wording promised "same
          // framing, lighting, and palette" — and framing is the one thing inspired must
          // NOT keep. Dogfooded 2026-08-17 against a brief that could not have been
          // clearer ("do NOT copy it exactly... a completely new scene and layout"): the
          // ad came back with the reference's split panel, its five tilted cards, its
          // glowing panel and its logo corner, with only the words changed. Indistinguish-
          // able from the `exact` run on the same reference.
          //
          // So the fallback now names what carries over and what does not. It fires
          // whenever the per-ad concept read comes back empty, which is exactly when
          // there is no written scene to keep the two apart.
          const scene = concept?.scene?.trim()
            || `A NEW scene for ${business.name || "this business"} in the style of your shared ad: `
              + "its palette, lighting, mood and type treatment carry over, and the composition, "
              + "framing and subject are this business's own.";
          return {
            ad_index: ad.ad_index,
            angle_label: ad.angle_label,
            angle_hash: angleHash(angle),
            scene,
            summary: null,
            source: revise ? "user_edited" : "blot",
            reference_asset_id: referenceImage.asset_id || null,
            fidelity,
            ...sceneFactsFor(ad),
            ...(concept?.scene ? {} : { read_failed: true }),
          };
        }

        const isVideo = ad.media_format === "video";
        const directed = await artDirectAd({
          product,
          business,
          angle,
          // The claim, set as designed type in the frame. artDirectAd branches on this:
          // given a headline it opens [TEXT THAT MUST APPEAR IN THE IMAGE] and designs a
          // treatment for it; given nothing it is told the ad carries NO text and the
          // picture must argue alone — which, for software, still leaves the interface
          // words the craft line asks for, so the ad ends up with words that claim
          // nothing. Passing it here is what puts the claim in the scene the owner reads.
          // ⚠️ A GUARD, NOT A HINT. The model passes on_image_text for every ad because
          // the schema tells it to (an image ad with no claim argues nothing). For a
          // VIDEO that is actively wrong, and asking nicely in a describe() is exactly
          // the kind of rule that gets ignored on a busy turn — so a video scene is
          // drafted with no headline at all. artDirectAd already branches on this: given
          // nothing it designs a frame where the picture argues alone, which is what a
          // clip needs.
          // ⚠️ STRIPPED, NOT ASKED FOR. The prompt already bans em dashes and the
          // model ignores it — the same ~75% miss rate that made sanitizeCopy
          // deterministic for Meta copy. This is the OTHER copy surface and it was
          // never routed through that: live on 2026-08-16 two independent Lolliday
          // runs both drew "Book a Daydream Session — consult fee applies to your
          // event" into the picture. Worse than a chat slip, because a rendered em
          // dash is baked into a paid image and can only be fixed by paying for
          // another one. Punctuation is mechanical, so it is enforced in code.
          // ⚠️ RESOLVED, NOT READ OFF THE ARGUMENT. When the owner wrote the line this is
          // THEIR text, verbatim, and on_image_text is ignored for this ad — see the
          // picture-words gate above. Punctuation stripping still applies: an em dash
          // baked into a paid image can only be fixed by paying for another one.
          // One resolved value, shared with the stored record above, so the brief and the
          // shot can never carry different punctuation.
          headline: isVideo ? null : (sceneFactsFor(ad).on_image_text || null),
          // ⚠️ FLOORED FOR THE CLAIM-ALONE SHOT, because that is the one whose composition
          // depends on it. Everywhere else a missing button is a legitimate choice — plenty
          // of good ads let the platform's own button do that job — but a claim set large on
          // a bare field with nothing beneath it is the empty frame this register keeps
          // coming back as. A video carries no lettering at all, so it never takes one.
          reassurance: isVideo
            ? null
            : reassuranceForScene(ad, registerByIndex.get(ad.ad_index)?.name, ad?.offer),
          // The one instruction the art director cannot infer: the frame will MOVE, and
          // i2v continues whatever action it depicts.
          //
          // ⚠️ BOTH SOURCES OF OWNER DIRECTION, NOT JUST THE REVISION. This read only
          // `revise.user_change`, so direction given in the opening brief never
          // reached the art director and the owner had to see a wrong ad before they
          // could be heard. `ad.user_direction` is the same instruction arriving on
          // the first draft; a revision still wins, because it is the more recent
          // thing they said.
          userScene: isVideo
            ? videoSceneLock(revise?.user_change || ad.user_direction)
            : (revise?.user_change || ad.user_direction || null),
          // A clip renders 9:16, so the frame has to be COMPOSED tall, not cropped from a square.
          frameShape: isVideo ? "vertical" : "square",
          brand: brandVisual,
          assignedRegister: mineRegister,
          // Both halves, same as generateOneCreative: which shots are on the menu,
          // and the verbatim words for the one that quotes a customer.
          ...registerOpts,
          reviewProof,
          // ⚠️ THE WORDS, WHICH ONLY THE GATE EVER TRAVELLED WITH. `registerOpts.allowProof`
          // has been correct here since the proof inventory shipped, so this path opened the
          // proof register at exactly the right times and then gave the art director nothing
          // to set in it. Same failure the review quote block was written to avoid: an
          // instruction to set content with no content supplied gets content invented.
          proofPoints: printableProofPoints,
          peerRegisters: peers,
          // On a revision, the shot being replaced is the strongest anti-repetition
          // signal there is — without it a redraw re-runs an identical brief.
          replacingDirection: revise
            ? existing.find((s) => s.ad_index === ad.ad_index)?.scene || null
            : null,
          productImageUrls,
          brandMark,
          // ⚠️ ROTATES THE FINISH. This is the scene the OWNER approves, so a set
          // drafted without it shows them N pictures lit identically and the approval
          // bakes that in — the finish axis would be dead on the one path where the
          // decision is actually visible before it is paid for.
          adIndex: ad.ad_index,
        });

        if (!directed?.prompt) return { ad_index: ad.ad_index, error: "draft_failed" };

        // ⚠️ READ THE ACTION BACK. The lock tells the art director one continuous action,
        // product whole at the end — and live it wrote three beats ("a dog finishes using the
        // pad, a hand picks it up, carries it to the machine, drops it in") ending on a closed
        // door with the product out of frame. Every one of those is a rule it was given. The
        // playbook can read them off the text, so it does, and the caller re-drafts instead of
        // paying for a morph.
        if (isVideo && directed.motion) {
          const gaps = unaddressedFailures(directed.motion, { durationSec: 5 });
          if (gaps.length > 0) {
            return {
              ad_index: ad.ad_index,
              error: "shot_not_filmable",
              motion: directed.motion,
              failures: gaps.map((id) => SHOT_FAILURES.find((f) => f.id === id)?.fix).filter(Boolean),
            };
          }
        }
        return {
          ad_index: ad.ad_index,
          angle_label: ad.angle_label,
          angle_hash: angleHash(angle),
          scene: directed.prompt,
          summary: directed.summary || null,
          source: revise ? "user_edited" : "blot",
          // ⚠️ NOT RETURNED FOR A VIDEO (handled inside sceneFactsFor). The guard above
          // already stops the art director drawing words, but echoing them back here made
          // Blot read "Words on the image: 'Toss it in the wash. Done.'" out to the owner —
          // who then approves text the frame will not have. That is the original bug
          // inverted: the approval and the artefact still disagree, just the other way.
          ...sceneFactsFor(ad),
          // ⚠️ THE SHOT. Without this the action never leaves this function: normalizeScene
          // would have nothing to persist, the render would fall back to the image prompt,
          // and the clip would come back as a camera move over a static scene — which is the
          // exact bug `motion` was added to fix.
          motion: isVideo ? (directed.motion || null) : null,
          /**
           * ⚠️ THE THREE DECISIONS THIS PATH USED TO THROW AWAY. artDirectAd returns
           * `finish`, `typeSetting` and `evidence`, each added with a header comment
           * arguing that "a decision nobody can read is one nobody can grade" — and
           * this return dropped all three, so `approved_ad_scenes` carried `register`
           * and `register_source` and nothing else.
           *
           * The cost is not cosmetic. The menus in this pipeline are large (15
           * registers, 5 finishes, 15 overlay treatments, 10 type treatments) and the
           * suspicion is that every one of them collapses onto its rotation's starting
           * point. The only way anyone could check that was by reading the word
           * "catalogue" out of six raw prompt strings by hand. Persisted here, the
           * question is a query.
           *
           * jsonb blob, so no schema change.
           */
          finish: directed.finish || null,
          type_setting: directed.typeSetting || null,
          evidence: directed.evidence || null,
          is_video: isVideo,
        };
      }));

      const ok = drafted.filter((d) => !d.error);
      const failed = drafted.filter((d) => d.error).map((d) => d.ad_index);
      // A shot that cannot be filmed in one take is a DIFFERENT failure from a draft that
      // errored, and it has a specific fix — so say what was wrong with it.
      const notFilmable = drafted.filter((d) => d.error === "shot_not_filmable");
      // ⚠️ BEFORE the generic failure. When every ad's shot is unfilmable, ok.length is 0 and
      // the "couldn't draft" return below would swallow the one thing that makes this
      // recoverable — WHY it was rejected and how to fix it. "Couldn't draft the shots" reads
      // as an outage; "three beats will morph, cut it to one" reads as an instruction.
      if (ok.length === 0 && notFilmable.length > 0) {
        return JSON.stringify({
          error: "Those shots can't be filmed in one take.",
          not_filmable: notFilmable.map((d) => ({ ad_index: d.ad_index, shot: d.motion, fix: d.failures })),
          say_nothing_about_these:
            "Call propose_ad_scenes again with revise for each of these ads, applying the fix. Do NOT "
            + "describe these shots to the user — they cannot be filmed in one take and would come back "
            + "as a morph.",
        });
      }
      if (ok.length === 0) {
        return JSON.stringify({
          error: "Couldn't draft the shots.",
          suggestion: "Tell the user the art direction pass failed and offer to try again.",
        });
      }

      // Stored as DRAFTS, not approvals: the gate closes in confirm_ad_scenes only.
      // Parking them here is what lets the user say "go" next turn without the model
      // retyping a 200-word prompt — the same server-side-resolution principle that
      // keeps signed urls and asset ids out of tool JSON.
      // drafted_at is the clock confirm_ad_scenes reads to tell a current shot from
      // one the owner has since asked to change. Stamped here because this is the
      // only moment a shot is actually written.
      const draftedAt = new Date().toISOString();
      await persistApprovedScenes({
        supabase, userId, conversationId, conversation,
        scenes: ok.map((s) => ({ ...s, approved_at: null, drafted_at: draftedAt })),
        // `s.on_image_text` rides along in the spread above: it is what the owner
        // approved as the words on this picture, and the build renders from it.
      });

      /**
       * ⚠️ IF WE GOT AS FAR AS DRAWING PICTURES, THE DIAGNOSIS RUNG IS OVER — SAY SO
       * HONESTLY. A shot cannot exist before the angles, and the angles come after the
       * diagnosis, so reaching here with an unanswered diagnosis means the conversation
       * walked past it. Stamping `bypassed_at` (never `approved_at`) records that the
       * beat ended without agreement, which is what stops the angles and the copy citing
       * a stage "we agreed" when nobody agreed to anything.
       *
       * Fire-and-forget: a failed stamp costs an honest label, never the turn.
       */
      {
        const productId = context.conversation?.metadata?.active_product_id || null;
        const diagnosis = readCampaignDiagnosis(context.conversation, { productId });
        if (diagnosis && !diagnosisSettled(diagnosis)) {
          await bypassCampaignDiagnosis({
            supabase, userId, conversationId, conversation: context.conversation,
            bypassedAtIso: draftedAt,
          }).catch(() => {});
        }

        /**
         * ## ⚠️ THE ANGLES THIS TOOL IS DRAWING FOR WERE BEING THROWN AWAY
         *
         * Live 2026-09-12: a campaign was built with three angles, and the strategy
         * document recorded none of them. `confirm_angles` never fired — Blot wrote
         * "I've finalized the diagnosis and the angle set" in prose and called nothing —
         * so the only record of what that campaign argued was the ad copy itself.
         *
         * That is the failure class documented on confirm_ad_scenes, and the fix that
         * works for it is not more instruction. It is putting the write on a tool the
         * model actually calls. This one it always calls, because it produces something
         * the owner can see, and it ALREADY carries everything the field needs:
         * angle_label, hook, buyer_reason and awareness, per ad.
         *
         * ⚠️ RECORDED AS PROPOSED, NEVER AGREED. `confirm_angles` holds the transcript
         * gate, and it is the only thing that can honestly claim the owner signed off. A
         * backfill knows what was DRAWN, not what was AGREED, and recording the stronger
         * status would launder a guess into an approval — which is the same defect one
         * layer down.
         *
         * ⚠️ AND IT NEVER OVERWRITES A REAL CONFIRMATION. If confirm_angles did fire,
         * that record is settled and carries the owner's words; this must not replace it
         * with a weaker one written microseconds later.
         */
        const existingAngles = readStrategyWithLegacy(context.conversation, { productId });
        if (productId && fieldStatus(existingAngles, "angles") === STRATEGY_STATUS.UNSET) {
          const drawn = ok
            .map((s) => ({
              label: s.angle_label || null,
              buyer_reason: s.buyer_reason || null,
              hook: s.hook || null,
              awareness: s.awareness || null,
              angle_strategy: null,
              thesis_slot: null,
            }))
            .filter((a) => a.label);
          if (drawn.length) {
            await persistStrategyField({
              supabase, userId, conversationId, conversation: context.conversation,
              productId, name: "angles", value: drawn,
              status: STRATEGY_STATUS.PROPOSED, source: STRATEGY_SOURCE.BLOT_PROPOSED,
            }).catch(() => {});
          }
        }
      }

      const copied = ok.filter((s) => s.reference_asset_id);
      return JSON.stringify({
        scenes: ok.map((s) => ({
          ad_index: s.ad_index,
          angle_label: s.angle_label,
          // The SCENE is what the owner reviews. No render tail: that is appended
          // after approval and reads as a bug if shown.
          scene: s.scene,
          one_line: s.summary,
          // ⚠️ SAY THE ACTION OUT LOUD for a video. The owner is approving a clip; "what
          // happens" is the most important thing in it and it is not in the scene text.
          ...(s.motion ? { what_happens: s.motion } : {}),
          // Quote these words to the user. They are going ON the picture, they are the
          // only argument a scroller reads, and they are the easiest thing to get wrong.
          ...(s.on_image_text ? { words_on_the_picture: s.on_image_text } : {}),
          // The owner's own line, set as they wrote it. Worth saying back so they can
          // see it survived — this is the field that used to be quietly rewritten.
          ...(s.words_are_the_owners ? { these_words_are_the_users_own: true } : {}),
          // ⚠️ SAY THIS OUT LOUD FOR A VIDEO. Belt and braces on the same failure: the
          // model narrates its own arguments, so a video ad needs an explicit "there are
          // no words" in the result or it reads its on_image_text back to the owner.
          ...(s.is_video
            ? { words_on_the_picture: "NONE — this ad is a video. Do NOT mention any on-image text, headline or annotation when you describe this shot." }
            : {}),
          ...(s.reference_asset_id
            ? {
                copies_the_users_shared_image: true,
                fidelity: s.fidelity,
                ...(s.read_failed ? { reference_read_failed: true } : {}),
              }
            : {}),
        })),
        // The index is the key Blot passes back to `revise`; the label is what it
        // says out loud. Handing back only the index is how an owner was told
        // "Ad 0 is locked in, Ad 1 keeps failing" about ads Blot had just called
        // Ad 1 and Ad 2 one message earlier.
        ...(failed.length
          ? { failed_ad_indexes: failed, failed_ads_say: adLabelList(failed) }
          : {}),
        ...(notFilmable.length
          ? {
              not_filmable: notFilmable.map((d) => ({ ad_index: d.ad_index, shot: d.motion, fix: d.failures })),
              say_nothing_about_these:
                "Call propose_ad_scenes again with revise for each of these ads, applying the fix. Do NOT "
                + "describe these shots to the user — they cannot be filmed in one take and would come back "
                + "as a morph.",
            }
          : {}),
        awaiting: "user_confirmation",
        say_to_user:
          // ⚠️ NOTHING HAS BEEN GENERATED. Blot described these as "here are the three
          // shots", which reads as "the images exist" — the owner thought pictures had
          // been built when all that existed was text. Say what these are.
          "NOTHING has been generated yet and no credits have been spent — these are "
          + "DESCRIPTIONS of the pictures you are about to have made, and this is the "
          + "user's chance to change them before anything is drawn. Make that clear. "
          + "Put them to the user NOW as a short block — one ad per line, what the "
          + "picture IS in plain language, no hex codes and no crop/watermark talk. Then "
          + "ask if they want anything changed, and STOP. Do not call build_campaign in "
          + "this turn. If they name a change, call propose_ad_scenes again with "
          + "`revise`. If they say go, call confirm_ad_scenes."
          + (copied.length
            ? ` Ad(s) ${copied.map((s) => s.ad_index).join(", ")} copy the image the user shared, `
              + "so say which one copies it and how faithfully."
            : "")
          + (copied.some((s) => s.read_failed)
            // Honest, not alarming: the ad still builds from their image, the written
            // description is just vaguer than usual. Hiding that would have them
            // approve a specific-sounding plan that was never specific.
            ? ` For ad(s) ${copied.filter((s) => s.read_failed).map((s) => s.ad_index).join(", ")} `
              + "the detailed read of their image didn't come through, so that description "
              + "is general. The ad still builds FROM their image. Say so plainly in one "
              + "clause and offer to describe it themselves if they want it tighter."
            : "")
          + (failed.length ? ` Ad(s) ${failed.join(", ")} failed to draft — say so and offer a retry.` : ""),
      });
    },
  });
}
