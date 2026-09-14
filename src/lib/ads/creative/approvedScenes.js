/**
 * Owner-approved image prompts, per ad — the state behind the gate (issue #8).
 *
 * ## Why they live on the CONVERSATION
 *
 * The approval beat happens during planning, right after the angles are agreed and
 * BEFORE build_campaign runs. At that moment there is no `campaign_plans` row and no
 * cohort, so `phase_state` (which lives on `creative_cohort_drafts.locked_state`)
 * does not exist yet and cannot hold them. The conversation does, and it already
 * carries this kind of durable per-conversation state (`shared_asset_ids`,
 * `economics_pin`, `intake_state`). build_campaign transfers them onto the cohort
 * boxes at seed time, the same way asset_mapping becomes `provided_image`.
 *
 * ## ⚠️⚠️ THE ANGLE HASH IS ADVISORY. `ad_index` IS THE KEY.
 *
 * The original design keyed approvals to a hash of label+hook+buyer_reason, so that
 * rewriting an angle would drop that one ad's approval and the owner couldn't get a
 * picture arguing something they never agreed to. Sound in principle. It does not
 * survive contact with the actual runtime.
 *
 * Tool results do not reach the next turn, so the model RE-TYPES the angles from its
 * own prose on every single call. It paraphrases. Dogfooded 2026-08-11: the same
 * angle came through as "Product Novelty / AI Automation", then "Automation /
 * Novelty", then "AI Automation" — three hashes for one unchanged idea. Every
 * text-derived key churns, and each churn read as "the angle changed", which
 * re-opened the gate, re-drafted the shot at temperature 0.9, and bounced the build.
 * The owner watched three different pictures scroll past and could never approve one.
 *
 * Fuzzy matching does not save it either: "AI Automation" against
 * "Automation / Novelty" shares one token out of two.
 *
 * So identity is POSITIONAL. Ad 2's picture is ad 2's picture, and re-drawing it is
 * an explicit act (`revise`), never an inference from text the model just retyped.
 * The hash and the label are still stored and still shown — to Blot in the prompt
 * block and to the owner in chat — so a genuine angle rewrite is VISIBLE and can be
 * revised deliberately. Visibility, not enforcement. `pickApprovedScene` can still
 * be asked to enforce it; nothing in the build path does, on purpose.
 *
 * Pure except for `persistApprovedScenes`. Everything else is testable without IO.
 */

import { createHash } from "crypto";
import { adLabel, adLabelList } from "./adNumbering";

export const APPROVED_SCENES_KEY = "approved_ad_scenes";

/** Scenes are long; this is a sanity ceiling, not a product limit. */
const MAX_SCENE_CHARS = 4000;
const MAX_SCENES = 24;

/**
 * A stable fingerprint of what this ad has to argue.
 *
 * Only the three fields that change the PICTURE's job. Deliberately NOT the whole
 * angle object: `ad_count_in_angle`, `recommended_format` and friends shift for
 * reasons that have nothing to do with the shot, and hashing them would invalidate
 * approvals for free.
 */
export function angleHash(angle) {
  const parts = [
    (angle?.label || "").trim().toLowerCase(),
    (angle?.hook || "").trim().toLowerCase(),
    (angle?.buyer_reason || "").trim().toLowerCase(),
  ];
  return createHash("sha256").update(parts.join("")).digest("hex").slice(0, 16);
}

function normalizeScene(raw) {
  const adIndex = Number(raw?.ad_index);
  const scene = typeof raw?.scene === "string" ? raw.scene.trim() : "";
  if (!Number.isInteger(adIndex) || adIndex < 0 || !scene) return null;
  return {
    ad_index: adIndex,
    scene: scene.slice(0, MAX_SCENE_CHARS),
    angle_hash: typeof raw.angle_hash === "string" ? raw.angle_hash : null,
    angle_label: typeof raw.angle_label === "string" ? raw.angle_label : null,
    card_index: Number.isInteger(raw.card_index) ? raw.card_index : null,
    approved_at: typeof raw.approved_at === "string" ? raw.approved_at : null,
    // ⚠️ THE WORDS ON THE PICTURE, KEPT WITH THE SHOT. They used to live only inside
    // the scene prose, which works for a generated scene (the render sets that text
    // verbatim) and loses them entirely on a replication, where the render
    // instruction is built separately and reached for the Meta copy headline
    // instead. Live 2026-08-19: the scene read "Keep the headline exactly as: Meta
    // campaigns that run themselves" and the ad rendered "One chat runs your whole
    // Meta campaign".
    //
    // Held here so there is ONE record of what the owner approved, and both render
    // paths read it rather than each deciding for themselves.
    on_image_text: typeof raw.on_image_text === "string" && raw.on_image_text.trim()
      ? raw.on_image_text.trim()
      : null,
    // When this shot was DRAFTED, which is the clock the approval gate reads: a
    // scene the owner has given direction on since is out of date, however
    // confidently Blot described the change. See directionAfterDraft.js.
    drafted_at: typeof raw.drafted_at === "string" ? raw.drafted_at : null,
    // ⚠️ KEPT, because the video path needs it and normalizeScene is the only gate it
    // passes through. Dropping it here is invisible: the clip still renders, it just has no
    // action in it — which is exactly the bug this field was added to fix.
    motion: typeof raw.motion === "string" && raw.motion.trim() ? raw.motion.trim().slice(0, 400) : null,
    source: raw.source === "user_edited" ? "user_edited" : "blot",
    // Set when this shot COPIES an image the user shared. Kept so the beat can say so
    // out loud and the render path knows the scene is a restaging, not an invention.
    reference_asset_id: typeof raw.reference_asset_id === "string" ? raw.reference_asset_id : null,
    fidelity: raw.fidelity === "exact" ? "exact" : (raw.fidelity === "inspired" ? "inspired" : null),
    // ⚠️ THE SHOT TYPE, AND IT USED TO DIE HERE. The register is what decides whether an
    // ad is a product card, a wall of type or a photographed object — the single biggest
    // lever on whether the picture stops a scroll. It was computed in propose_ad_scenes,
    // used to write the scene, and dropped by this whitelist, so nothing downstream could
    // report which shots shipped and no learning pass could ever ask which ones worked.
    // product_learnings already keeps winning_angles/losing_angles: the loop was closed on
    // what an ad argues and open on what it looks like. Carried on the scene rather than in
    // a new column, so it reaches creative_cohort_drafts with no schema change.
    register: typeof raw.register === "string" && raw.register.trim()
      ? raw.register.trim().slice(0, 80)
      : null,
    // ⚠️ WHOSE WORDS THESE ARE, and the build now needs it. The owner's own line is
    // never overridden by anything; Blot's own line gets re-checked against the
    // agreed hook at build time, because the owner can change the headline AFTER a
    // shot is drafted and Blot may say it did so without redrawing. Without this
    // flag the build cannot tell those two cases apart, and re-checking would
    // overwrite a line the owner typed themselves.
    words_are_the_owners: raw.words_are_the_owners === true,
    // ⚠️ HOW that shot was arrived at: "chosen" when the model named it, "unstated" or
    // "off_menu" when it fell through to the ad's positional slot, "collided" when the
    // spread gate moved it. Without this the register alone cannot answer whether Blot
    // is reading the menu or coasting on position, and those need very different fixes.
    register_source: typeof raw.register_source === "string" && raw.register_source.trim()
      ? raw.register_source.trim().slice(0, 20)
      : null,
    /**
     * ⚠️ THE OTHER THREE DECISIONS, DROPPED BY THIS SAME WHITELIST UNTIL NOW.
     *
     * `register` above carries the note explaining that it "used to die here". These
     * are the identical bug one layer over: artDirectAd decides a finish, a type
     * setting and the evidence behind the shot, each added with a comment arguing
     * that a decision nobody can read is one nobody can grade, and all three were
     * computed, used to write the scene, and thrown away by this whitelist.
     *
     * It matters because the suspicion is that every menu in this pipeline collapses
     * onto its rotation's starting point — 15 registers, 5 finishes, 10 type
     * treatments, and six live prompts that all took the positional default. Proving
     * or refuting that meant reading raw prompt strings by hand. With these
     * persisted it is a query.
     */
    finish: typeof raw.finish === "string" && raw.finish.trim()
      ? raw.finish.trim().slice(0, 40)
      : null,
    type_setting: typeof raw.type_setting === "string" && raw.type_setting.trim()
      ? raw.type_setting.trim().slice(0, 60)
      : null,
    evidence: typeof raw.evidence === "string" && raw.evidence.trim()
      ? raw.evidence.trim().slice(0, 400)
      : null,
  };
}

/** Read the approved set off a conversation row. Always an array. */
export function readApprovedScenes(conversation) {
  const raw = conversation?.metadata?.[APPROVED_SCENES_KEY];
  const list = Array.isArray(raw?.scenes) ? raw.scenes : [];
  return list.map(normalizeScene).filter(Boolean);
}

/**
 * The approved scene for one ad, or null when there is none or it went stale.
 *
 * ⚠️ Pass `angle` only if you WANT text-derived strictness, and read the header first:
 * the model paraphrases angles between turns, so a hash mismatch usually means
 * "retyped", not "rewritten". Nothing in the build path passes it.
 *
 * @param {Array} scenes — from readApprovedScenes
 * @param {number} adIndex
 * @param {Object} [angle] — the angle as it stands NOW
 * @param {number|null} [cardIndex] — for carousels, which card
 */
export function pickApprovedScene(scenes, adIndex, angle = null, cardIndex = null) {
  const match = (scenes || []).find(
    (s) => s.ad_index === adIndex
      && (cardIndex == null ? s.card_index == null : s.card_index === cardIndex),
  );
  if (!match) return null;
  if (angle && match.angle_hash && match.angle_hash !== angleHash(angle)) return null;
  return match;
}

/**
 * Which ads still need approval, given the angles as they stand now.
 * Returns the ad indexes with no live approval — the gate's open set.
 */
export function unapprovedAdIndexes(scenes, adsWithAngles) {
  const out = [];
  for (const { ad_index: adIndex, angle, card_index: cardIndex = null } of adsWithAngles || []) {
    if (!pickApprovedScene(scenes, adIndex, angle, cardIndex)) out.push(adIndex);
  }
  return out;
}

/**
 * Pure merge → { merged, changed }. An incoming scene REPLACES the one for its
 * (ad_index, card_index) slot: a revision is the new truth, not an addition.
 */
export function mergeApprovedScenes(existing, incoming) {
  const current = (Array.isArray(existing) ? existing : []).map(normalizeScene).filter(Boolean);
  const next = (Array.isArray(incoming) ? incoming : []).map(normalizeScene).filter(Boolean);
  if (next.length === 0) return { merged: current, changed: false };

  const keyOf = (s) => `${s.ad_index}:${s.card_index ?? "-"}`;
  const byKey = new Map(current.map((s) => [keyOf(s), s]));
  let changed = false;
  for (const scene of next) {
    const key = keyOf(scene);
    const prev = byKey.get(key);
    // ⚠️ `approved_at` MUST be part of this comparison. confirm_ad_scenes approves by
    // re-writing the SAME scene text with a timestamp on it, so comparing only the
    // text and hash reports "nothing changed", skips the write, and the approval is
    // silently lost. That shipped once: the owner said "looks good", the write was
    // skipped, the re-read still showed the ads unapproved, and Blot re-drafted them
    // at temperature 0.9 — a loop that showed a different picture every turn and
    // could never be approved.
    if (prev
      && prev.scene === scene.scene
      && prev.angle_hash === scene.angle_hash
      && prev.approved_at === scene.approved_at) continue;
    byKey.set(key, scene);
    changed = true;
  }
  if (!changed) return { merged: current, changed: false };

  const merged = [...byKey.values()]
    .sort((a, b) => (a.ad_index - b.ad_index) || ((a.card_index ?? -1) - (b.card_index ?? -1)))
    .slice(0, MAX_SCENES);
  return { merged, changed: true };
}

/**
 * Drop approvals whose angle moved. Returns { merged, dropped } where `dropped` is
 * the ad indexes that lost their approval, so the caller can say so out loud rather
 * than silently re-opening the gate.
 */
export function invalidateStaleScenes(scenes, adsWithAngles) {
  const liveHash = new Map(
    (adsWithAngles || []).map(({ ad_index: adIndex, angle }) => [adIndex, angleHash(angle)]),
  );
  const merged = [];
  const dropped = [];
  for (const s of scenes || []) {
    const expected = liveHash.get(s.ad_index);
    // An ad no longer in the set keeps nothing; an ad whose angle changed loses it.
    if (expected === undefined) { dropped.push(s.ad_index); continue; }
    if (s.angle_hash && s.angle_hash !== expected) { dropped.push(s.ad_index); continue; }
    merged.push(s);
  }
  return { merged, dropped: [...new Set(dropped)] };
}

/**
 * The state of the picture beat, as a prompt block — Blot's memory of it.
 *
 * ⚠️ Without this, the beat cannot complete. `toMessages()` rebuilds history as
 * {role, content} only, so a tool RESULT never survives into the next turn
 * (project_tool_results_dont_survive_turns). On the turn where the owner says "looks
 * good", Blot has no record of ever having drafted anything — so it re-calls
 * propose_ad_scenes and asks again, forever. Same failure and same remedy as
 * renderPriorResearchBlock: read the durable state back and hand it over as fact.
 *
 * State of the conversation, not a rule. The one imperative here is the routing —
 * which tool the next turn should reach for — because that is exactly the knowledge
 * the dropped tool result took with it.
 *
 * ⚠️ IT WAS SILENT ON THE TURN THAT MATTERED MOST. With no scenes drafted this
 * returned "" — so on the one turn where Blot had nothing and was about to invent
 * something, the prompt said nothing at all about the state of the beat, and the
 * only thing standing against it was a paragraph in a 2,000-word block.
 *
 * Live 2026-08-18, and verbatim what that paragraph already describes from
 * 2026-08-15: Blot wrote out three picture descriptions ("Here's what I'm planning
 * to draft"), the owner replied "Great, build it", and propose_ad_scenes then ran
 * for the FIRST time 19 seconds later. The shots it returned were not the ones
 * described — the refund ad went from a guarantee badge on a card to two blocks of
 * flat colour — so the owner was shown a second set and asked to approve again. The
 * invented description cost a turn and the approval it collected was worthless.
 *
 * An empty beat is a STATE, and stating it is the cheapest thing that contradicts
 * the impulse. It is per-turn and it sits near the user's message, where the plan
 * state already goes for the same reason: recency beats a rule read once.
 *
 * @param {Array} scenes — from readApprovedScenes
 * @param {Object} [opts]
 * @param {boolean} [opts.building] — is this turn on the campaign-building path? The
 *   empty-state line is for that path only; an analyze turn managing a live campaign
 *   has no picture beat to be at the start of.
 */
export function renderAdScenesBlock(scenes, { building = false } = {}) {
  const list = (Array.isArray(scenes) ? scenes : []).map(normalizeScene).filter(Boolean);
  if (list.length === 0) {
    if (!building) return "";
    return [
      "[AD PICTURES — NONE DRAFTED YET]",
      "No shot exists for any ad in this campaign. There is nothing on file to show the "
      + "user and nothing for them to approve.",
      "A picture exists only once propose_ad_scenes has returned it. Until then you have "
      + "an ANGLE, which is what the ad ARGUES — not a shot, which is what it LOOKS LIKE. "
      + "Those are decided by different steps and the second one has not run.",
      "So: say you are drafting the shots, call propose_ad_scenes, and describe what it "
      + "hands back. A description you write first is not what gets drawn — the tool never "
      + "reads it — so any approval it collects is for a picture that will not be made, and "
      + "the user has to be asked a second time about the real one.",
    ].join("\n");
  }

  const pending = list.filter((s) => !s.approved_at);
  const approved = list.filter((s) => s.approved_at);
  // The label is what the user reads; ad_index is the key the tools take.
  const label = (s) => `${adLabel(s.ad_index)} (ad_index ${s.ad_index})${s.angle_label ? ` — ${s.angle_label}` : ""}`;

  const lines = [
    "[AD PICTURES ALREADY DRAFTED THIS CHAT]",
    ...list.map((s) => `- ${label(s)}: ${s.approved_at ? "APPROVED" : "drafted, awaiting the user's go"}.`),
  ];

  if (pending.length > 0) {
    lines.push(
      `The shot${pending.length > 1 ? "s" : ""} for ${adLabelList(pending.map((s) => s.ad_index))} `
      + "have ALREADY been drafted and shown to the user, and they are saved. You wrote them; "
      + "you just cannot see them in the history above. Do NOT draft them again and do NOT "
      + "describe them again as if they were new."
      + "\nIf the user's latest message approves them (\"looks good\", \"go\", \"build it\", "
      + "\"yes\"), call confirm_ad_scenes NOW and nothing else."
      + "\nIf the user asks for a change to one ad, call propose_ad_scenes with `revise` for "
      + "that ad only."
      + "\nIf the user says something unrelated, just answer it. Re-drafting spends real money "
      + "and replaces the picture they were reading, so the user can never approve anything.",
    );
  }
  if (approved.length > 0 && pending.length === 0) {
    lines.push(
      "Every shot is approved. The next step is build_campaign, which renders these exact "
      + "scenes. Do not re-draft or re-confirm them.",
    );
  }
  return lines.join("\n");
}

/**
 * Persist approved scenes onto the conversation.
 *
 * Fresh-read-before-write, touching ONLY this key, so a parallel turn's metadata
 * survives (same contract as persistSharedAssetIds). Best-effort: any failure
 * returns { persisted: false } without throwing, because a write failure must not
 * lose the turn — but note the caller must NOT treat that as approval, or the gate
 * would open on a failed save.
 */
export async function persistApprovedScenes({
  supabase, userId, conversationId, conversation, scenes,
}) {
  if (!supabase || !userId || !conversationId) return { persisted: false, skipped: "missing_args" };
  const incoming = (Array.isArray(scenes) ? scenes : []).map(normalizeScene).filter(Boolean);
  if (incoming.length === 0) return { persisted: false, skipped: "no_scenes" };

  const { data: fresh, error: readErr } = await supabase
    .from("conversations")
    .select("metadata")
    .eq("id", conversationId)
    .eq("user_id", userId)
    .maybeSingle();
  if (readErr || !fresh) return { persisted: false, skipped: "fresh_read_failed" };

  const freshMeta = fresh.metadata || {};
  const existing = Array.isArray(freshMeta[APPROVED_SCENES_KEY]?.scenes)
    ? freshMeta[APPROVED_SCENES_KEY].scenes
    : [];
  const { merged, changed } = mergeApprovedScenes(existing, incoming);
  if (!changed) return { persisted: false, skipped: "no_change" };

  const nextMeta = { ...freshMeta, [APPROVED_SCENES_KEY]: { scenes: merged } };
  const { error: writeErr } = await supabase
    .from("conversations")
    .update({ metadata: nextMeta })
    .eq("id", conversationId)
    .eq("user_id", userId);
  if (writeErr) return { persisted: false, skipped: "write_failed" };

  // Mirror in-memory so the rest of this turn sees the approval it just took.
  if (conversation?.metadata) conversation.metadata = nextMeta;
  return { persisted: true, count: merged.length };
}
