/**
 * The shots THIS business can actually take, with what each one is for.
 *
 * ⚠️ The chooser must see each shot's own guidance at pick time, not after.
 * Register names alone (bare labels pooled from all business types) give the
 * model nothing to judge fit from, and a description delivered to artDirectAd
 * only after the register is already chosen is one step too late to matter.
 *
 * So this renders the real menu, for the real business type, with each shot's
 * guidance attached — and names what is NOT available and why. Facts to the
 * model, the pick stays the model's: the same contract as the format block that
 * sits beside it in the prompt.
 *
 * ⚠️ Unavailable shots are shown, not hidden. `registersForBusinessType` already
 * drops the person and testimonial shots when there is no consent and no review,
 * and dropping them silently is why nobody ever learns the shot exists. Saying
 * "founder / talking head — needs a photo of a real person on file" is what lets
 * Blot offer to go and get one, which is the whole of the proof problem.
 *
 * ⚠️ The testimonial gate is not knowable here, and saying so is better than
 * guessing. `resolveReviewProof` reads voice_anchors, which buildBrandKit does not
 * carry, so runBlot cannot resolve it without a query this block does not justify. It defaults
 * open, matching registersForBusinessType's own default. For saas and app that is
 * exact — neither menu has a shot that quotes a customer — and for ecommerce it can
 * list "the customer's own words" that propose_ad_scenes then filters. That is a menu
 * one item too long, not a wrong ad.
 *
 * The PROOF gate is known here, because proof points live on ad_guidance and the brand
 * kit carries that. It is the one the owner will hit most: almost nobody has a
 * credential on file the first time, and naming what it needs is the whole point —
 * "needs a credential you can stand behind" is a question Blot can put to them, and
 * save_proof_point is what turns their answer into an available shot.
 *
 * Pure — no IO. The caller passes what it already holds; nothing here fetches.
 */

import {
  registersForBusinessType,
  resolveBusinessType,
} from "@/lib/ai/agents/blot/creativePhase/generation/businessTypeRegisters";
import { partitionShotsByAwareness } from "./awarenessShots";

/** What a gated shot is waiting on, in the owner's terms rather than the code's. */
const NEEDS = {
  person: "a photo of a real person from this business, or their go-ahead to use a generated one",
  testimonial: "a customer review on file to quote",
  proof: "a credential the owner can stand behind — a customer count, a certification, an "
    + "award, a review score. Ask them, and record what they say with save_proof_point",
};

/**
 * ⚠️ Attribute by the shot's own name, not by inferring which gate is off from the
 * flags. With three gates, guessing from flags can tell the owner to go find a
 * customer review when what the shot actually needs is a certification, and a
 * wrong ask is worse than no ask.
 */
const NEEDS_FOR = (name) => {
  if (/proof/i.test(name)) return NEEDS.proof;
  if (/customer's own words|testimonial/i.test(name)) return NEEDS.testimonial;
  return NEEDS.person;
};

const split = (entry) => {
  const at = entry.indexOf(" - ");
  return at === -1
    ? { name: entry.trim(), guidance: "" }
    : { name: entry.slice(0, at).trim(), guidance: entry.slice(at + 3).trim() };
};

/**
 * @param {Object} args
 * @param {Object} [args.brandKit]        — buildBrandKit's FLAT shape (industry, business_description)
 * @param {boolean} [args.hasProductPhoto]
 * @param {boolean} [args.allowPersonIdentity] — from resolvePeopleSource/canDepictPerson
 * @param {boolean} [args.allowTestimonial]    — from resolveReviewProof/canQuoteCustomer
 * @param {boolean} [args.allowProof]          — from resolveProofInventory/hasUsableProof
 * @param {string|null} [args.awareness] — the Schwartz stage this set speaks to. Sorts
 *        the menu into what suits this reader and what is a stretch; NEVER removes a
 *        shot. Omit and the menu renders exactly as it did before awareness existed.
 * @returns {{businessType, available, stretch, awarenessReason, unavailable}}
 */
export function resolveShotMenu({
  brandKit = null,
  hasProductPhoto = true,
  allowPersonIdentity = true,
  allowTestimonial = true,
  allowProof = true,
  awareness = null,
} = {}) {
  // ⚠️ description AND industry, matching resolveBusinessType's own ladder. Passing
  // only the label is how a florist filed under "Professional Services" became SaaS.
  const businessType = resolveBusinessType({
    industry: brandKit?.industry,
    description: brandKit?.business_description,
    hasProductPhoto,
  });

  const all = registersForBusinessType(businessType).map(split);
  const allowed = new Set(
    registersForBusinessType(businessType, { allowPersonIdentity, allowTestimonial, allowProof })
      .map((e) => split(e).name),
  );

  const permitted = all.filter((r) => allowed.has(r.name));
  const unavailable = all
    .filter((r) => !allowed.has(r.name))
    .map((r) => ({ name: r.name, needs: NEEDS_FOR(r.name) }));

  // ⚠️ Two different kinds of "no", kept apart. `unavailable` is an evidence gate —
  // the shot cannot be made honestly and the fix is to go and get a review or a
  // credential. `stretch` is a judgement — the shot is makeable and is simply aimed
  // at a reader this set is not talking to. Collapsing them would tell an owner to
  // find a customer review in order to unlock a shot that needs no such thing.
  const { fits, stretch, reason } = partitionShotsByAwareness(permitted, awareness);

  return {
    businessType,
    available: fits,
    stretch,
    awarenessReason: reason,
    unavailable,
  };
}

/**
 * The prompt block. Empty string when there is nothing useful to say, so the
 * caller can `if (block) parts.push(block)` like every sibling block does.
 */
export function renderShotMenuBlock(menu) {
  if (!menu?.available?.length) return "";

  const lines = [
    "[SHOT MENU — WHAT THIS BUSINESS CAN SHOW]",
    "The kinds of picture available for this advertiser. Name one in `register` per ad when "
    + "you call propose_ad_scenes, and give each ad in the set a different one.",
    // ⚠️ Said out loud, because a list reads as a ranking whether or not one is meant.
    // The order exists so the first entries are different MEDIA — a screen, then type,
    // then a designed graphic — which is about a set not looking like one ad three
    // times. It says nothing about which shot is better, and the best shot for an ad is
    // routinely further down.
    "The order below is not a ranking. It groups the list so a set can spread across "
    + "different kinds of picture, and the right shot for an ad is as often near the "
    + "bottom as the top.",
    "",
  ];
  for (const { name, guidance } of menu.available) {
    lines.push(guidance ? `- ${name} — ${guidance}` : `- ${name}`);
  }
  // ⚠️ Listed, not dropped. These are shots this business really can take; they are
  // just aimed at a reader further up or down the awareness ladder. Saying so lets
  // the model reach for one deliberately when an angle earns it — a comparison shot
  // for a cold audience is usually wrong and is occasionally the whole idea.
  if (menu.stretch?.length) {
    lines.push(
      "",
      `A stretch for this ad's reader, because ${menu.awarenessReason}. Available, and worth `
      + "taking only when this particular angle earns it:",
    );
    for (const { name, guidance } of menu.stretch) {
      lines.push(guidance ? `- ${name} — ${guidance}` : `- ${name}`);
    }
  }
  if (menu.unavailable.length) {
    lines.push(
      "",
      "Not available yet, and each one is a thing you can ASK the owner for rather than a "
      + "closed door:",
    );
    for (const { name, needs } of menu.unavailable) lines.push(`- ${name} — needs ${needs}`);
  }
  lines.push(
    "",
    // ⚠️ The reason, not a ranking. An ordered "best first" list here would be a
    // playbook, and the judgement is the model's: it can see what this business
    // sells and what each ad argues, and this file cannot.
    "Pick the shot whose evidence actually proves THAT ad's angle. A set where every ad is "
    + "the same kind of picture is a set testing one idea three times.",
  );
  return lines.join("\n");
}
