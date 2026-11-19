/**
 * The strategy's ads, one per chosen concept: Blot's copy on top of what the owner settled.
 *
 * Blot writes three lines per ad at the build (adCopySchema), except a v2 ad, which carries its
 * drafted copy (draftOf). Everything else is already
 * decided and is filled here, so nothing the owner chose can drift on the way to Meta: the
 * angle and what it works on come from their angle pick, the hook from the concept word for
 * word, and the picture's source from what they said at the images step. Pure.
 */
import { isV2 } from "@/lib/ads/creative/v2/flag";
import { withOwnerPicture } from "@/lib/ads/creative/v2/ownerPicture";
import { conceptOrder } from "../concepts/conceptsRecord";
import { imageChoiceFor } from "../images/imagesRecord";

const norm = (v) => String(v || "").trim().toLowerCase();

/** The images step's answer in the ad's own fields. No answer means Blot makes the picture. */
function pictureFields(choice) {
  const none = { creative_source: "generate", asset_id: null, reference_use: null, reference_index: null, picture_direction: null };
  if (!choice) return none;
  if (choice.source === "own_ad") return { ...none, creative_source: "owner_asset", asset_id: choice.asset_id };
  if (choice.source === "reference") {
    return { ...none, creative_source: "owner_reference", asset_id: choice.asset_id || null, reference_use: choice.use || "inspiration", reference_index: choice.reference_index ?? null };
  }
  if (choice.source === "describe") return { ...none, picture_direction: choice.description };
  return none;
}

/**
 * Returns { ads } in angle order, or { fix } naming what Blot has to change: a chosen
 * concept with no copy, or copy for a concept nobody chose.
 */
/**
 * ⚠️ A V2 AD THAT BLOT DRAWS CARRIES ITS OWN COPY (owner call 2026-09-30). The concept wrote the
 * headline, primary text and description with its picture, and the owner picked it on that
 * basis, so the build does not write it again: the draft is used unless Blot sends an entry for
 * that ad, which it does only when propose_strategy refused one of the drafted lines.
 */
const draftOf = (c, images) => {
  const pic = imageChoiceFor(images, c.id);
  return isV2(c) && c.draft && (!pic || pic.source === "generate" || pic.source === "describe") ? c.draft : null;
};

/** The concept as it will be drawn: a v2 one whose picture the owner described carries their words. */
export const asDrawn = (c, images) => {
  const pic = imageChoiceFor(images, c.id);
  return isV2(c) && pic?.source === "describe" && pic.description ? withOwnerPicture(c, pic.description, pic.drawn || null) : c;
};

export function adsFromConcepts({ concepts = [], angles = [], images = null, written = [], ownerIdeas = [] }) {
  const byId = new Map(written.map((w) => [norm(w.concept_id), w]));
  const ideaById = new Map((ownerIdeas || []).map((w) => [norm(w.concept_id), w]));
  const ids = new Set(concepts.map((c) => c.id));
  const missing = concepts.filter((c) => !byId.has(c.id) && !draftOf(c, images)).map((c) => c.id);
  const unknown = written.map((w) => w.concept_id).filter((id) => !ids.has(norm(id)));
  const unwritten = concepts.filter((c) => c.needs_writing && !ideaById.has(c.id)).map((c) => c.id);
  const fix = [
    missing.length ? `Write the copy for every ad in [CONCEPTS]. Missing: ${missing.join(", ")}.` : null,
    unknown.length ? `These are not ads in [CONCEPTS]: ${unknown.join(", ")}. Use the ids listed there.` : null,
    unwritten.length ? `Write up the owner's own ideas in owner_ideas (angle, hook and tags). Missing: ${unwritten.join(", ")}.` : null,
  ].filter(Boolean);
  if (fix.length) return { fix };

  const angleOf = (c) => angles.find((a) => norm(a.label) === norm(c.angle)) || null;
  const ordered = [...concepts].sort(conceptOrder);
  return {
    ads: ordered.map((c) => {
      // The owner's own idea, as Blot wrote it up at this build.
      const idea = c.needs_writing ? ideaById.get(c.id) : null;
      const angle = idea ? { label: idea.angle, angle_strategy: idea.angle_strategy, awareness: idea.awareness, buyer_reason: null } : angleOf(c);
      const draft = draftOf(c, images);
      const drawn = asDrawn(c, images);
      const copy = byId.get(c.id) || { primary_text: draft?.primary_text || "", headline: draft?.headline || "", description: draft?.description || "" };
      return {
        angle: angle?.label || c.angle,
        angle_strategy: angle?.angle_strategy ?? c.angle_strategy ?? null,
        buyer_reason: angle?.buyer_reason ?? null,
        awareness: angle?.awareness ?? null,
        // A v2 picture with no words is a chosen outcome: falling back to the headline would print it.
        // The words a described picture asked for replace the concept's own (v3/describedAd).
        hook: isV2(c) ? drawn.hook || "" : idea?.hook || c.hook || copy.headline,
        primary_text: copy.primary_text,
        headline: copy.headline,
        description: copy.description,
        // The button the concept chose with its copy (v2); null lets the objective decide at the build.
        cta: draft?.cta || null,
        from_owner: Boolean(c.from_owner || angle?.from_owner),
        concept_id: c.id,
        tags: idea?.tags || c.tags || null,
        // The whole ad as its concept drew it (creative/v2): the render reads it; null on the old road.
        // A described picture rides inside it (asDrawn), so it stays on the v2 road.
        design: drawn.design || null,
        // What the owner provided carries its own picture (run as it is, a reference, their
        // description); every other picture is what the images step said. A description not yet
        // written into an image prompt keeps riding as picture_direction, so the build writes it.
        ...(c.source ? pictureFields(c) : drawn.design?.owner_described && drawn.design.image_prompt ? pictureFields(null) : pictureFields(imageChoiceFor(images, c.id))),
      };
    }),
  };
}
