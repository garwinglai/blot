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
 */
import { isV2 } from "@/lib/ads/creative/v2/flag";
import { withIdea } from "@/lib/ads/creative/v2/ideaToBox";
import { otherAdLines } from "@/lib/ads/creative/v2/reviseAd";
import { getPlanProductForCreative } from "@/lib/ads/plan/planAccessors";
import { deriveStatus } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { writeChatIdeas } from "@/lib/ai/agents/blot/imageTools/makeChatAds";
import { updateDraft } from "../tools/sharedHelpers";
import { boxReference, readBoxReference } from "./boxReference";
import { meterFor } from "@/lib/billing/credits";

/** The draft's product, in the shape the writer takes. Pure. */
export function planProduct(plan) {
  const p = getPlanProductForCreative(plan?.plan_data);
  return { productId: p?.id || null, productUrls: [], title: p?.title || null };
}

/** Open boxes Blot draws that have no v2 idea yet; not the owner's own finished image. Pure. */
export function needsWriting(box) {
  const use = box?.provided_image ? box.provided_image.use || (box.provided_image.ad_ready === true ? "drop_in" : "seed") : null;
  return deriveStatus(box) !== "complete" && !isV2(box?.angle) && use !== "drop_in";
}

/** @returns {Promise<object[]>} the draft's creatives after the write (unchanged when nothing needed it) */
export async function writeOpenBoxes(ctx, { plan, creatives = [], boxes = null }) {
  const toWrite = (boxes || creatives).filter(needsWriting);
  if (!toWrite.length) return creatives;
  const product = planProduct(plan);
  const written = await Promise.all(toWrite.map(async (box) => writeChatIdeas(ctx, {
    product, kind: "chat", count: 1,
    ownerSaid: box.angle?.label ? `This ad argues: ${box.angle.label}${box.angle.hook ? `. Its line: "${box.angle.hook}"` : ""}` : null,
    alreadyMade: otherAdLines(creatives, box.ad_index),
    reference: await readBoxReference(await boxReference(ctx.supabase, ctx.userId, box).catch(() => null), { meter: meterFor(ctx, "creative") }),
  }).then((r) => [box.ad_index, r.ideas?.[0] || null]).catch((err) => {
    console.warn("[writeOpenBoxes] write failed, the box builds as it is", { ad_index: box.ad_index, err: err?.message });
    return [box.ad_index, null];
  })));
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
