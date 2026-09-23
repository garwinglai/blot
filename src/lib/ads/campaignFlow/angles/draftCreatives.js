/**
 * Draft the whole creative at the ADS step: the words that go on each picture, and the
 * image prompt that will actually make it.
 *
 * ⚠️ THE PROMPT SHOWN HERE IS THE PROMPT THAT RUNS. It is stored on the angles record and
 * written onto the box as `approved_scene` at build, which `generateOneCreative`
 * short-circuits the art director for. That is the whole point: this product's scar is a
 * picture DESCRIBED in chat and then generated from something else, collecting agreement
 * for an ad that never existed (`propose_ad_scenes`, deleted). Showing a prompt that is
 * not binding would rebuild that bug with a nicer screen in front of it. Showing the real
 * one closes it — the owner reads, edits, and approves the exact instruction.
 *
 * ⚠️ IT RUNS THE SAME TWO PASSES THE RENDER PATH RUNS, ON THE SAME CONTEXT. `planCohortBriefs`
 * writes the set's on-image lines with every ad in view (so two ads never open the same
 * way), then `artDirectAd` writes one prompt per ad. `buildCreativePhaseContext` is reused
 * with `plan: null` — it already falls back to an explicit product — so the art director
 * sees the same brand palette, business type, register rotation, proof gates and product
 * photos it would see at render time. A thinner context here would mean worse pictures
 * than today, permanently, because the approved prompt is the only one that runs.
 *
 * ⚠️ AN AD RUNNING THE OWNER'S OWN FINISHED PICTURE IS SKIPPED ENTIRELY. There is nothing
 * to art-direct: their file ships as it is. It gets no prompt and the message says so.
 *
 * ⚠️ THE OFFER ARRIVES FROM THE OFFER STEP, NOT FROM THE PLAN. `ctx.plan` is still null
 * here — the strategy is written after this — but the promotion the owner named is agreed
 * one step earlier and passed in, so the art director sees the real one. It used to see
 * none, because the offer was decided after the ads it should have been shaping.
 *
 * Best-effort per ad, always: a failed or slow draft leaves that ad without a prompt, and
 * generation art-directs it at render time exactly as it does today. Never throws.
 */
import { buildBrandKit } from "@/lib/brand/buildBrandKit";
import { buildCreativePhaseContext } from "@/lib/ai/agents/blot/creativePhase/buildCreativePhaseContext";
import { planCohortBriefs } from "@/lib/ai/agents/blot/creativePhase/generation/planCohortBriefs";
import { artDirectAd } from "@/lib/ai/agents/blot/creativePhase/generation/artDirectAd";
import { registerForAdIndex } from "@/lib/ai/agents/blot/creativePhase/generation/buildArtDirectorPrompt";
import { divisionForAdIndex } from "@/lib/ai/agents/blot/creativePhase/generation/frameworks";
import { resolveBusinessType } from "@/lib/ai/agents/blot/creativePhase/generation/businessTypeRegisters";
import { resolvePeopleSource, canDepictPerson } from "@/lib/ads/creative/resolvePeopleSource";
import { resolveReviewProof, canQuoteCustomer, reviewsFromAnchors } from "@/lib/ads/creative/resolveReviewProof";
import { resolveProofInventory, printableProof } from "@/lib/ads/creative/proofInventory";
import { resolveBrandLogoUrl } from "@/lib/ads/creative/resolveBrandLogo";
import { fetchProductGrounding } from "@/lib/ai/shared/productImages";
import { pictureWords, insiderWords, foreignDomains } from "./pictureWords";
import { carriesWhatItIs } from "./saysWhatItIs";

/** An ad whose picture Blot is making. The owner's own finished ad has nothing to direct. */
export const needsPicture = (ad) => ad?.creative_source !== "owner_asset";

/** The shape planCohortBriefs and artDirectAd read an angle in (see toBoxAngle). */
const toAngle = (ad) => ({
  label: ad.angle,
  angle_strategy: ad.angle_strategy,
  buyer_reason: ad.buyer_reason,
  awareness: ad.awareness,
  hook: ad.hook,
});

/**
 * The gates that decide which shots this advertiser may even be assigned: whether a human
 * can be claimed as them, whether a customer can be quoted, and whether there is a real
 * credential to set. Resolved once for the set, exactly as the render path resolves them
 * per ad — an unavailable shot must never be ASSIGNED, not merely discouraged in prose.
 */
function shotGates(ctx, awareness) {
  const reviews = reviewsFromAnchors(ctx?.voice_anchors);
  const reviewProof = resolveReviewProof({ reviews });
  const proofPoints = printableProof(resolveProofInventory({ adGuidance: ctx?.brand?.ad_guidance || null, reviews }));
  const peopleSource = resolvePeopleSource({ assets: ctx?.assets || [], adGuidance: ctx?.brand?.ad_guidance || null });
  return {
    reviewProof,
    proofPoints,
    personOpts: {
      allowPersonIdentity: canDepictPerson(peopleSource),
      allowTestimonial: canQuoteCustomer(reviewProof),
      allowProof: proofPoints.length > 0,
      awareness: awareness || null,
    },
  };
}

/**
 * @returns {Promise<Object>} ad_index → { overlay_text, replaces, image_prompt, summary }, only for
 *   the ads that have one. `{}` when nothing could be drafted, which is not an error.
 */
export async function draftCreatives({ supabase, userId, product, ads = [], offer = null, saysWhatItIs = null }) {
  const wanted = ads.map((ad, i) => (needsPicture(ad) ? i : null)).filter((i) => i !== null);
  if (!supabase || !userId || !wanted.length) return {};

  try {
    const brandKit = await buildBrandKit(supabase, userId);
    const ctx = await buildCreativePhaseContext({ supabase, userId, brandKit, plan: null, product });

    // Positional args, and it returns the product row plus its one resolved photo — the
    // same read the render path grounds on, so the art director sees the same object.
    const grounded = await fetchProductGrounding(supabase, userId, product?.id).catch(() => null);
    const productImageUrls = [grounded?.image_url].filter(Boolean);
    const hasProductPhoto = productImageUrls.length > 0;

    // The on-image lines, written with the whole set in view so two ads never carry the
    // same words. One call for the set, the same as the render path.
    const briefs = await planCohortBriefs({
      creativeCtx: ctx,
      boxes: wanted.map((i) => ({ ad_index: i, angle: toAngle(ads[i]) })),
      product,
      productImageUrls,
    }).catch(() => null);

    const businessType = resolveBusinessType({
      industry: ctx?.business?.industry || null,
      description: ctx?.business?.description || null,
      hasProductPhoto,
    });
    const logoUrl = await resolveBrandLogoUrl(supabase, userId).catch(() => null);
    const brandMark = ctx?.business?.name || logoUrl
      ? { name: ctx?.business?.name || null, hasArtwork: Boolean(logoUrl), soleImage: Boolean(logoUrl) && !hasProductPhoto }
      : null;

    const drafted = {};
    const directions = {};

    const draftOne = async (i, replacingDirection = null, replacingFaults = []) => {
      const ad = ads[i];
      const angle = toAngle(ad);
      const brief = briefs?.[i] || null;
      /**
       * ⚠️ THE HOOK IS THE LINE ON THE PICTURE. That is what it was always for — it is the
       * thing that stops a scroll — and it had drifted into being a field the owner reads at
       * approval and then never sees again.
       *
       * Two passes were writing an opening line and neither knew about the other.
       * `planCohortBriefs` wrote `overlay_text` for the frame, and the ads step wrote the
       * `hook` the owner signs off, so an owner approved "You built a company, not a
       * media-buying desk." and the picture drew something else entirely. Same class as
       * every shown-versus-shipped defect this flow has had: the agreed line was not the
       * line that ran.
       *
       * `pictureWordsForBox` already half-believed this — at render time it swaps the
       * drawn words back to the hook when they do not carry it. Deciding it here instead
       * means the prompt, the approval and the render all name one line.
       *
       * The cohort pass's line is the fallback, for an ad whose hook came back empty.
       */
      const briefLine = typeof brief?.overlay_text === "string" && brief.overlay_text.trim() ? brief.overlay_text.trim() : null;
      const overlay = (typeof ad.hook === "string" && ad.hook.trim() ? ad.hook.trim() : null) || briefLine;
      const gates = shotGates(ctx, ad.awareness);

      const directed = await artDirectAd({
        // ⚠️ THE PRICE RIDES ALONG. The grounded row carries the title, live description and
        // the formatted price the picture is allowed to show; without it the art director
        // is told to use the advertiser's own numbers and shown none.
        product: grounded ? { ...grounded, price_cents: product?.price_cents ?? null } : product || null,
        business: { name: ctx?.business?.name || null, industry: ctx?.business?.industry || null, audience: ctx?.business?.target_audience || null },
        currency: ctx?.market?.currency || "USD",
        angle,
        // ⚠️ THE OWNER'S OWN PROMOTION, agreed at the offer step before the ads are
        // written. It used to be null here because the offer was decided in the strategy,
        // which is written AFTER this — so the one lever with the most pull on a hook
        // reached the picture too late to be in it.
        offer,
        headline: overlay,
        /**
         * ⚠️ THE FRAME WAS BEING ASKED TO REINVENT A LINE THAT ALREADY EXISTED.
         *
         * The brief holds the HOOK to what the reader has already lived and explicitly NOT
         * to what only the product can show. `headlineSaysWhatItIs` holds the HEADLINE to
         * naming what is sold. The art director was handed the hook alone and asked to come
         * up with a second line doing the headline's job — so the one field written to say
         * what the thing is never reached the surface being checked for saying it.
         *
         * Measured 2026-09-22 on a three-ad set: every frame failed `saysNothing`, twice
         * through the redraw loop, while the headlines beside them read "Blot finds your
         * winning Meta ad" and "Blot audits your Meta ads, $59/mo". The words were right
         * there. Nothing carried them across.
         */
        supportingLine: typeof ad.headline === "string" && ad.headline.trim() ? ad.headline.trim() : null,
        callouts: [],
        reassurance: null,
        brand: ctx?.brand?.visual || null,
        brandMark,
        // Set only on a redraw: the shot being replaced, so the model changes register
        // rather than restyling the same panel. See the redraw pass below.
        replacingDirection,
        /**
         * ⚠️ AND WHAT WAS WRONG WITH IT. "This shot did not land" was all a redraw used to
         * be told, so a frame rejected for saying nothing came back saying nothing in a
         * different register — which is exactly what happened live 2026-09-22, twice in a
         * row. The faults are already computed to decide the redraw; not passing them was
         * asking the model to guess at a reason we were holding.
         */
        replacingFaults,
        // Their own words about this picture always win, and they are already quote-gated.
        userScene: typeof ad.picture_direction === "string" && ad.picture_direction.trim() ? ad.picture_direction.trim() : null,
        // The rotation has to come from the same menu the brief shows, or a set comes back
        // as the same two shots with the other registers live and unreachable.
        assignedRegister: registerForAdIndex(i, businessType, gates.personOpts),
        // The register says WHAT is depicted; this says how the frame is arranged around
        // it. Rotated for the same reason, and for the same reason it is only a start.
        assignedDivision: divisionForAdIndex(i),
        peerRegisters: [...new Set(wanted.filter((j) => j !== i).map((j) => registerForAdIndex(j, businessType, gates.personOpts)))],
        productImageUrls,
        // The finish rotates on this: without it every ad in a set is lit the same way.
        adIndex: i,
        ...gates.personOpts,
        reviewProof: gates.reviewProof,
        proofPoints: gates.proofPoints,
      }).catch(() => null);

      if (!directed?.prompt && !overlay) return;
      return { direction: directed?.summary || null, entry: {
        overlay_text: overlay,
        replaces: typeof brief?.replaces === "string" && brief.replaces.trim() ? brief.replaces.trim() : null,
        image_prompt: directed?.prompt || null,
        // ⚠️ `looksLike`, NOT `summary`. `summary` (direction_summary) is written for the
        // NEXT ad to avoid repeating this one — designer shorthand, by design. This is the
        // line the owner reads while approving, with the prompt folded away behind it.
        // Same call as the prompt, so it cannot describe a different picture.
        summary: directed?.looksLike || null,
      } };
    };

    await Promise.all(wanted.map(async (i) => {
      const first = await draftOne(i);
      if (!first) return;
      drafted[i] = first.entry;
      directions[i] = first.direction;
    }));

    /**
     * ⚠️ ONE REDRAW FOR A FRAME THAT ONLY READS TO SOMEBODY ALREADY INSIDE THE PRODUCT.
     *
     * Telling this pass who is reading was not enough on its own — measured 2026-09-22, the
     * run after that instruction landed drew "ROAS last week: 4.1 -> This week: 1.2" and
     * "Audience: Scaling buyers, 35-54". The brief that competes with it is the one asking
     * for the product doing what the headline claims "in its own words", and an instruction
     * competing with its own context loses. So the words are read back instead.
     *
     * `replacingDirection` is the existing channel for exactly this and its own instruction
     * is the right one: change the register, not just the props. A variation of a status
     * panel is another status panel.
     *
     * Best-effort, once, and only kept if it is actually better — a redraw that comes back
     * worse leaves the first one standing, and both cost one art-direction call.
     */
    const owned = [product?.product_url, grounded?.product_url, ctx?.business?.website].filter(Boolean);
    /**
     * Everything wrong with a frame that can be decided without judgment: words only an
     * insider reads, an address that is not theirs, and a line another ad in this same set
     * is already using — live, ad 1's picture read "Still no straight answer?" while ad 2's
     * hook was "Another month of ad spend, still no straight answer."
     */
    const faultsIn = (entry, i) => {
      const words = pictureWords(entry?.image_prompt, entry?.overlay_text);
      const others = wanted.filter((j) => j !== i)
        .flatMap((j) => [ads[j]?.hook, ads[j]?.headline])
        .filter((t) => typeof t === "string" && t.trim().length > 12)
        .map((t) => t.toLowerCase());
      const echoes = words.filter((w) => others.some((o) => o.includes(w.toLowerCase().replace(/[?.!]+$/, ""))));

      /**
       * ⚠️ A FRAME THAT ONLY ASKS SPENDS THE STRONGEST SURFACE IN THE AD ON SETUP. Live
       * 2026-09-22 a picture's entire text was "Which ad paid off?" — a stranger reads the
       * one element they are guaranteed to see and learns nothing about what is sold. A
       * question is a fine opening; it is not a finished frame on its own.
       */
      const onlyAsks = words.length > 0 && words.every((w) => w.trim().endsWith("?"));

      /**
       * ⚠️ AND IT HAS TO SAY WHAT IS BEING SOLD, in the words only this business would use.
       * The same bar the headline is held to one step earlier, applied where the picture's
       * words finally exist. Skipped when the set is empty, so an ad whose frame is meant to
       * be wordless is never redrawn for having no words.
       */
      const saysNothing = words.length > 0 && saysWhatItIs?.size
        && !words.some((w) => carriesWhatItIs(w, saysWhatItIs));

      /**
       * ⚠️ REASONS, NOT A COUNT. The count decides whether to redraw; the reasons are what
       * the redraw is told. They are written as the reader's experience rather than as the
       * rule that fired, because "a stranger learns nothing" is something a model can
       * design against and "failed saysWhatItIs" is not.
       */
      return [
        ...insiderWords(words).map((w) => `"${w}" is trade jargon the reader would not use`),
        ...foreignDomains(words, owned).map((w) => `"${w}" is a web address this business does not own`),
        ...echoes.map((w) => `"${w}" repeats a line another ad in this set already uses`),
        ...(onlyAsks ? ["every word in the frame was a question, so it opened and never said what is sold"] : []),
        ...(saysNothing ? ["nothing in the frame said what is being sold, so a stranger seeing only the picture learns nothing about it"] : []),
      ];
    };

    /**
     * ⚠️ ONCE WAS NOT ENOUGH. Live 2026-09-22, a flagged frame came back flagged again
     * ("Retargeting", "Lookalike" in a status panel) and the fallback quietly kept it,
     * because a redraw is only taken when it is better. Two attempts, best one wins, and a
     * frame with no faults never costs a second call.
     */
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const flagged = wanted
        .map((i) => [i, drafted[i] ? faultsIn(drafted[i], i) : []])
        .filter(([, faults]) => faults.length);
      if (!flagged.length) break;
      await Promise.all(flagged.map(async ([i, faults]) => {
        const retry = await draftOne(i, directions[i], faults);
        if (!retry) return;
        if (faultsIn(retry.entry, i).length < faults.length) {
          drafted[i] = retry.entry;
          directions[i] = retry.direction;
        }
      }));
    }

    return drafted;
  } catch (err) {
    console.error("[draftCreatives] failed:", err?.message || err);
    // Nothing drafted means generation art-directs at render time, which is today's path.
    return {};
  }
}
