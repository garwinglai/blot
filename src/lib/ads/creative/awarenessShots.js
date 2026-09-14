/**
 * Awareness to shot: what the reader knows decides what the picture shows.
 *
 * AWARENESS_CHROME sets how loud the text treatment is. This maps awareness to the
 * shot itself. A comparison table argues against alternatives to a reader who does
 * not know alternatives exist, and a price burst answers an objection nobody has yet.
 *
 * ## Ordering, not blocking
 *
 * ⚠️ Nothing here deletes a shot. The shot menu gives the model facts and the pick
 * stays the model's, so a misfit shot stays listed and pickable, carrying the reason
 * it is a stretch. What awareness decides outright is the deterministic rotation.
 *
 * ## Unlisted means "fits anywhere"
 *
 * A register absent from SHOT_AWARENESS suits every stage. Registers get added to
 * businessTypeRegisters regularly, and a stricter default would make a new shot
 * silently vanish from every awareness stage at once.
 *
 * Pure, no IO.
 */

import { AWARENESS_STAGES } from "@/lib/ai/agents/blot/creativePhase/generation/frameworks";

const ALL_STAGES = AWARENESS_STAGES;

/**
 * Which stages each shot does real work for.
 *
 * Keys are register NAMES exactly as businessTypeRegisters writes them (the part
 * before " - "). A typo here is silent — it makes a shot look unlisted, which
 * degrades to "fits anywhere" rather than breaking — so awarenessShots.test.js
 * asserts every key is a real register name.
 */
export const SHOT_AWARENESS = {
  // ── Ecommerce ──────────────────────────────────────────────────────────────
  "problem moment": ["unaware", "problem_aware", "solution_aware"],
  "the customer's own words": ["solution_aware", "product_aware", "most_aware"],
  "benefit stack": ["solution_aware", "product_aware", "most_aware"],
  // product_aware because the objection this reader is holding is usually "does it
  // actually work", and a before/after answers that one directly. Not unaware: a
  // before/after is a comparison, and AWARENESS_GUIDANCE puts comparison at
  // solution_aware — a reader who does not know the category has no "before" to
  // recognise as a problem.
  "before / after": ["problem_aware", "solution_aware", "product_aware"],
  "payoff in use": ["unaware", "problem_aware", "solution_aware"],
  // most_aware earns a place here: a reader who has decided still watches the thing
  // do the thing, and without it an ecommerce set at that stage falls to two shots
  // the moment the testimonial gate is closed — which it is for almost every new
  // advertiser.
  "demo / proof": ["solution_aware", "product_aware", "most_aware"],
  "in-situ": ["unaware", "problem_aware", "solution_aware", "most_aware"],
  // product_aware because UGC is the format that answers "does this actually work
  // for someone like me", which IS the objection this reader is holding.
  UGC: ["unaware", "problem_aware", "product_aware"],
  // The one shot that shows nothing and proves nothing. It is already the
  // deliberate exception at the bottom of its menu; this says the one place it is
  // the RIGHT answer — a reader who has decided and wants to see the thing.
  "studio packshot": ["most_aware"],

  // ── SaaS ───────────────────────────────────────────────────────────────────
  "one card, close up": ["solution_aware", "product_aware", "most_aware"],
  "big type on brand colour": ["unaware", "problem_aware", "most_aware"],
  "comparison table": ["solution_aware", "product_aware"],
  // Shows the product doing the thing, so it lands the same way `interface hero` and
  // `one card` do: useless to someone who does not know the category exists, and the
  // most direct answer once they are comparing. Shared with the app menu by name.
  "layered mockup": ["solution_aware", "product_aware", "most_aware"],
  // The wide view is the whole job at once, which is what a reader weighing options and a
  // reader holding an objection both want. A cold reader has no job to recognise yet.
  "the desktop window": ["solution_aware", "product_aware", "most_aware"],
  // Two figures answer "is it worth it", which is the objection at the bottom of the
  // ladder — the same placement `proof on the wall` gets, and for the same reason.
  "the metric card pair": ["product_aware", "most_aware"],
  "the workflow": ["problem_aware", "solution_aware"],
  "the fix in progress": ["problem_aware", "solution_aware"],
  "interface hero": ["solution_aware", "product_aware", "most_aware"],
  "the output": ["solution_aware", "product_aware"],
  "before / after workflow": ["problem_aware", "solution_aware"],
  "the odd one out": ["unaware", "problem_aware", "solution_aware"],
  conversation: ["unaware", "problem_aware", "solution_aware"],
  "annotated screen": ["solution_aware", "product_aware"],
  "diagram / vector": ["unaware", "problem_aware", "solution_aware"],
  "proof on the wall": ["product_aware", "most_aware"],
  "the stand-in object": ["unaware", "problem_aware"],
  "founder / talking head": ["unaware", "problem_aware", "product_aware"],

  // ── App ────────────────────────────────────────────────────────────────────
  "phone in frame": ["solution_aware", "product_aware", "most_aware"],
  "screen sequence": ["solution_aware", "product_aware"],
  "in-the-moment": ["unaware", "problem_aware"],
  // The app menu is the shortest of the four (6 shots), so it is the one that goes
  // thin first. The outcome is a fine thing to show a reader who is ready.
  "the result": ["solution_aware", "product_aware", "most_aware"],

  // ── Local service ──────────────────────────────────────────────────────────
  // product_aware because "will they do it right" is the objection a service buyer
  // actually holds, and watching the work is what answers it.
  "the work being done": ["problem_aware", "solution_aware", "product_aware"],
  "big type": ["unaware", "problem_aware", "most_aware"],
  // product_aware because for a service the premises ARE the proof — "are these
  // people real and are they any good" is the objection, and the room answers it.
  "the place": ["unaware", "solution_aware", "product_aware", "most_aware"],
  "the person": ["unaware", "problem_aware", "product_aware"],
  "the customer's moment": ["unaware", "problem_aware"],
};

/**
 * Why a shot is a stretch at each stage — ONE sentence per stage, not per shot.
 *
 * Written per stage on purpose. Thirty-two individual reasons is thirty-two things
 * to keep true as the menus change, and the honest answer is the same every time:
 * it is a property of the READER, not of the shot.
 */
export const AWARENESS_MISFIT_REASON = {
  unaware:
    "this reader does not know the category exists, so anything that compares options, quotes "
    + "a customer or shows a price is answering a question they have not asked yet",
  problem_aware:
    "this reader feels the problem but has not started shopping, so proof and pricing land "
    + "before they are looking for either",
  solution_aware:
    "this reader is comparing options, so a shot that neither differentiates nor demonstrates "
    + "leaves the comparison unmade",
  product_aware:
    "this reader knows you and is holding one specific objection, so a shot that does not "
    + "attack an objection is a lap they have already run",
  most_aware:
    "this reader has decided and wants a reason to act now, so a shot that re-explains the "
    + "problem sends them back up the ladder",
};

/**
 * The register NAME out of whatever shape the caller holds.
 *
 * ⚠️ Three shapes reach here and all must work. An unmatched name reads as
 * "unlisted", which silently turns the partition into a no-op.
 * `registersForBusinessType` yields full entries ("problem moment - the situation
 * the buyer is stuck in..."), `registerNamesForBusinessType` yields bare names, and
 * shotMenu yields `{name, guidance}` objects.
 */
function nameOf(entry) {
  const raw = typeof entry === "string" ? entry : entry?.name;
  const text = String(raw || "").trim();
  const at = text.indexOf(" - ");
  return at === -1 ? text : text.slice(0, at).trim();
}

/** True when this shot does real work at this stage (unlisted shots fit anywhere). */
export function shotFitsAwareness(entry, awareness) {
  const stage = String(awareness || "").trim();
  if (!ALL_STAGES.includes(stage)) return true;
  const stages = SHOT_AWARENESS[nameOf(entry)];
  if (!Array.isArray(stages) || stages.length === 0) return true;
  return stages.includes(stage);
}

/**
 * Split a menu into the shots that suit this reader and the ones that are a stretch.
 *
 * With no awareness set, everything is a fit and `stretch` is empty — so a caller
 * that does not know the stage renders exactly the menu it rendered before.
 *
 * @param {Array<string|{name: string}>} entries — register names, or objects with one
 * @param {string|null} awareness
 * @returns {{fits: Array, stretch: Array, reason: string|null}}
 */
export function partitionShotsByAwareness(entries, awareness) {
  const list = Array.isArray(entries) ? entries : [];
  const stage = String(awareness || "").trim();
  if (!ALL_STAGES.includes(stage)) return { fits: list, stretch: [], reason: null };

  const fits = [];
  const stretch = [];
  for (const entry of list) {
    (shotFitsAwareness(entry, stage) ? fits : stretch).push(entry);
  }
  // ⚠️ Never hand back an empty menu. A business type whose whole menu is a stretch
  // for this stage still needs a list to pick from.
  if (fits.length === 0) return { fits: list, stretch: [], reason: null };

  return { fits, stretch, reason: AWARENESS_MISFIT_REASON[stage] || null };
}

/**
 * The names to ROTATE through for a set at this awareness. Unlike the menu, this
 * one really does narrow: the rotation is a deterministic starting point and there
 * is no reason to start an ad from a shot its reader is wrong for.
 */
export function rotatableShotsForAwareness(names, awareness) {
  return partitionShotsByAwareness(names, awareness).fits;
}
