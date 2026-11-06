/**
 * The ad writer's briefs (writeAdIdeas), by job. Pure.
 *
 * ⚠️ THE PER-STEP BRIEFS ARE GONE (step 4 of the one-agent simplification, 2026-10-31). This file
 * held a brief for each of the campaign machine's steps (intake, product, gaps, offer, own ads, ad
 * count, angles, pictures, confirm, build, review), ~720 lines read last on every campaign turn.
 * What they taught that still matters lives in THE_WORK (simple/theWork.js) as principles, and the strategy and
 * handoff guidance on build_campaign's description. What stays is the writer's half.
 */
import { CONCEPT_CRAFT_V2, conceptCraft } from "@/lib/ads/creative/v2/conceptCraft";
import { reviseBrief } from "@/lib/ads/creative/v2/reviseBrief";
import { describedWriterBrief } from "@/lib/ads/creative/v3/brief";
import { deriveAdCapacity } from "../angles/adCapacity";
import { creativePlan } from "../ownAds/creativePlan";
import { chosenAngles } from "../angles/anglePickRecord";

/**
 * How many ads the menu holds: what the budget runs (or the slots their own ads leave), plus two
 * alternates the owner can swap in. Owner call 2026-09-30.
 */
export function adsToWrite({ ownAds, research }) {
  const runs = creativePlan({ ownAds, research })?.slots || deriveAdCapacity(research)?.max_ads || 2;
  return { runs, write: runs + 2 };
}

const CREATIVE_DIRECTOR = "You are the creative director at the best performance ad shop in the world. This client is paying you to make Meta feed ads you would genuinely bet their money on.";

/**
 * What the owner has already seen from Blot for this business (offeredBefore.js). Without it the
 * same profile wrote the same four bets on every menu (dogfood 2026-10-05). Not banned: a bet comes
 * back when it is still the first one Blot would make.
 */
export function offeredBlock(offered = []) {
  if (!offered?.length) return null;
  return `WHAT THIS OWNER HAS ALREADY SEEN FROM YOU, in earlier sets for this business:\n${offered.join("\n")}\n`
    + "They have read these. At most one comes back, and only when you would still bet on it first. Every other ad is a bet they have not seen.";
}

// Outside a campaign the owner asked for pictures (owner call 2026-10-02): the schema has no copy fields.
const IMAGE_ONLY = "THE OWNER ASKED FOR IMAGES. There is no campaign, so write no ad copy: no headline, primary text, description or button. The words on the image are the only words, and the picture carries the ad.";

/**
 * ⚠️ ON A LIVE CAMPAIGN, WHAT IT TESTED COMES FIRST, SO THE NEW AD IS A NEW BET (owner call
 * 2026-10-02). Plain chat passes no list: it is free creation.
 */
function chatAdBrief({ count = 1, alreadyMade = [], resultsSay = null, imageOnly = false, offered = [] }) {
  const made = alreadyMade.length ? `WHAT THIS CAMPAIGN HAS ALREADY TESTED:\n${alreadyMade.join("\n")}` : null;
  const ads = count === 1 ? "one ad" : `${count} ads`;
  return [
    CREATIVE_DIRECTOR,
    made,
    offeredBlock(offered),
    resultsSay ? `WHAT THE RESULTS SAY: ${resultsSay}` : null,
    `Make ${ads}${made ? `${count === 1 ? ", a" : ", each a"} different bet from everything this campaign has tested, never one of its lines again` : ""}.`
    + " When the owner said what it should argue or show, it argues and shows that, the way they meant it. The rest is yours to make as strong as your best ad.",
    imageOnly ? IMAGE_ONLY : null,
    // Only the points this job has: no copy rules on an image, no set rules on one ad (conceptCraft).
    conceptCraft({ copy: !imageOnly, many: count > 1, history: Boolean(made || resultsSay) }),
  ].filter(Boolean).join("\n\n");
}

function chosenAnglesBlock(anglePick) {
  const chosen = chosenAngles(anglePick);
  if (!chosen.length) return null;
  return [
    "THE ANGLES THE OWNER CHOSE, in their order:",
    ...chosen.map((o, i) => `  ${i + 1}. ${o.label}: ${o.argument}${o.buyer_reason ? ` (why them: ${o.buyer_reason})` : ""}${o.from_owner ? " [their own]" : ""}`
      + `${o.words ? `\n     Words settled with the owner: "${o.words}"` : ""}${o.picture ? `\n     Picture settled with the owner: ${o.picture}` : ""}`),
  ].join("\n");
}

/** The first set of ads, the shape creativeEval grades. */
function menuBrief(ctx) {
  const { runs, write } = adsToWrite(ctx);
  return [
    CREATIVE_DIRECTOR,
    offeredBlock(ctx.offered),
    `Make ${write} ads, in the order you would bet on them. The budget runs ${runs}, so the top ${runs} are what runs if the owner hands the choice back. The rest are alternates they can swap in.`,
    CONCEPT_CRAFT_V2,
  ].filter(Boolean).join("\n\n");
}

/**
 * What writeAdIdeas sends, by job: "menu" (the first set), "typed" (ads for angles the owner named),
 * "chat" (ads made in chat, or a new test on a live campaign), "revise" and "described" (the one ad
 * the owner described, with only their words: v3/brief.js).
 */
export function renderAdWriterBrief(kind, ctx = {}) {
  if (kind === "described") return [describedWriterBrief(ctx.description, ctx.words), ctx.imageOnly ? IMAGE_ONLY : null].filter(Boolean).join("\n\n");
  if (kind === "chat") return chatAdBrief(ctx);
  if (kind === "revise") return [reviseBrief(ctx), CONCEPT_CRAFT_V2].join("\n\n");
  if (kind === "typed") {
    const ask = ctx.onePerAngle
      ? "Write one finished ad for each of these angles, in this order. Each ad's argument is its angle's label, word for word. Where words or a picture were settled with the owner, the ad uses them exactly."
      : "Write one or two finished ads for each of these angles, strongest first. Each ad's argument is its angle's label, word for word.";
    return [chosenAnglesBlock(ctx.anglePick), ask, CONCEPT_CRAFT_V2].filter(Boolean).join("\n\n");
  }
  return menuBrief(ctx);
}
