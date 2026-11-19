/**
 * Writes a v2 ad into each open draft box that has none, so the build draws every ad on the v2
 * road (migration item 3, 2026-10-02).
 *
 * ⚠️ AN OPEN BOX WITHOUT A V2 IDEA DREW ON THE OLD ART DIRECTOR: one seeded from an older angle
 * lock, or added from the Ads page and never discussed. Each now gets its own ad from the one
 * writer, a different bet from the campaign's other ads. A box that has an angle keeps arguing it,
 * and copy the owner already agreed stays as agreed.
 *
 * A box built from an ad the owner gave to copy is written from that ad's read (migration item 4).
 * A picture the owner described is that ad, exactly as they described it (v3/describedAd).
 */
import { isDrawable } from "@/lib/ads/creative/v2/flag";
import { withIdea } from "@/lib/ads/creative/v2/ideaToBox";
import { writeDescribedAd } from "@/lib/ads/creative/v3/describedAd";
import { wordsTheyAsked } from "@/lib/ads/creative/v3/askedWords";
import { researchForAd } from "@/lib/ads/creative/v2/adProfile";
import { otherAdLines } from "@/lib/ads/creative/v2/reviseAd";
import { getPlanProductForCreative } from "@/lib/ads/plan/planAccessors";
import { deriveStatus } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { writeChatIdeas } from "@/lib/ai/agents/blot/imageTools/makeChatAds";
import { updateDraft } from "../tools/sharedHelpers";
import { boxReference, readBoxReference, isReferenceBox } from "./boxReference";
import { meterFor } from "@/lib/billing/credits";

/** The draft's product, in the shape the writer takes. Pure. */
export function planProduct(plan) {
  const p = getPlanProductForCreative(plan?.plan_data);
  return { productId: p?.id || null, productUrls: [], title: p?.title || null };
}

/** Open boxes Blot draws that have no drawable idea yet; not the owner's own finished image. Pure. */
export function needsWriting(box) {
  const use = box?.provided_image ? box.provided_image.use || (box.provided_image.ad_ready === true ? "drop_in" : "seed") : null;
  return deriveStatus(box) !== "complete" && !isDrawable(box?.angle) && use !== "drop_in";
}

/**
 * A box whose picture the owner described: that ad, with the words they asked for, or the box's own
 * line when they asked for none (they picked the ad for it).
 */
async function describedBox(ctx, box, product) {
  const meter = meterFor(ctx, "creative");
  const description = box.angle.picture_direction;
  const [research, asked] = await Promise.all([researchForAd(ctx, product.productId), wordsTheyAsked(description, { meter })]);
  const words = asked === null ? box.angle?.hook || null : asked;
  const { idea } = await writeDescribedAd({ research, description, words, copy: true, meter });
  return { ideas: [{ ...idea, argument: box.angle?.label || idea.argument }] };
}

/** An open box with nothing to go on: no angle, no reference. Pure. */
export const isBlankBox = (box) => needsWriting(box) && !box?.angle?.label && !isReferenceBox(box);

/**
 * `angles`: ad_index → the angle Blot chose for a blank box in chat (one angle engine, 2026-10-30).
 * `names`: ad_index → its short name, which labels the ad in place of the writer's sentence.
 * @returns {Promise<object[]>} the draft's creatives after the write (unchanged when nothing needed it)
 */
export async function writeOpenBoxes(ctx, { plan, creatives = [], boxes = null, angles = null, names = null }) {
  const toWrite = (boxes || creatives).filter(needsWriting);
  if (!toWrite.length) return creatives;
  const product = planProduct(plan);
  // ⚠️ ADS WITH NOTHING TO GO ON ARE WRITTEN TOGETHER (2026-10-05). Written one call each, side by
  // side, each saw only the ads already there, so two added ads could make the same bet as each
  // other. One call writes them as a set: each a different bet from the rest and from the campaign.
  const blank = toWrite.filter(isBlankBox);
  const own = toWrite.filter((b) => !blank.includes(b));
  // The angles Blot chose, one per blank box in order; the writer picks only when there are none
  // (a build resumed with no chat turn).
  const chosen = blank.map((b) => String(angles?.get?.(b.ad_index) || "").trim());
  const fromChat = chosen.every(Boolean) ? chosen : null;
  const together = blank.length
    ? writeChatIdeas(ctx, { product, kind: "chat", count: blank.length, angles: fromChat, alreadyMade: otherAdLines(creatives, null) })
      .then((r) => blank.map((b, i) => {
        const idea = r.ideas?.[i] || null;
        const name = names?.get?.(b.ad_index);
        return [b.ad_index, idea && name ? { ...idea, argument: name } : idea];
      }))
      .catch((err) => {
        console.warn("[writeOpenBoxes] write failed, the boxes build as they are", { count: blank.length, err: err?.message });
        return [];
      })
    : Promise.resolve([]);
  const each = Promise.all(own.map(async (box) => (box.angle?.picture_direction ? describedBox(ctx, box, product) : writeChatIdeas(ctx, {
    product, kind: "chat", count: 1,
    ownerSaid: box.angle?.label ? `This ad argues: ${box.angle.label}${box.angle.hook ? `. Its line: "${box.angle.hook}"` : ""}` : null,
    alreadyMade: otherAdLines(creatives, box.ad_index),
    reference: await readBoxReference(await boxReference(ctx.supabase, ctx.userId, box).catch(() => null), { meter: meterFor(ctx, "creative") }),
  })).then((r) => [box.ad_index, r.ideas?.[0] || null]).catch((err) => {
    console.warn("[writeOpenBoxes] write failed, the box builds as it is", { ad_index: box.ad_index, err: err?.message });
    return [box.ad_index, null];
  })));
  const written = [...await together, ...await each];
  const ideas = new Map(written.filter(([, idea]) => idea));
  if (!ideas.size) return creatives;
  const planId = plan?.id || ctx?.creativePhasePlanId || ctx?.planId;
  const next = await updateDraft(ctx.supabase, ctx.userId, planId, (current) => ({
    creatives: current.map((c) => {
      const idea = ideas.get(c?.ad_index);
      if (!idea || !needsWriting(c)) return c;
      const filled = withIdea(c, idea);
      return c.agreed_copy ? { ...filled, agreed_copy: c.agreed_copy } : filled;
    }),
  }));
  return next || creatives;
}
