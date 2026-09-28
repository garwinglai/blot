/**
 * The strategy's ads, one per chosen concept: Blot's copy on top of what the owner settled.
 *
 * Blot writes three lines per ad at the build (adCopySchema). Everything else is already
 * decided and is filled here, so nothing the owner chose can drift on the way to Meta: the
 * angle and what it works on come from their angle pick, the hook from the concept word for
 * word, and the picture's source from what they said at the images step. Pure.
 */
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
export function adsFromConcepts({ concepts = [], angles = [], images = null, written = [] }) {
  const byId = new Map(written.map((w) => [norm(w.concept_id), w]));
  const ids = new Set(concepts.map((c) => c.id));
  const missing = concepts.filter((c) => !byId.has(c.id)).map((c) => c.id);
  const unknown = written.map((w) => w.concept_id).filter((id) => !ids.has(norm(id)));
  const fix = [
    missing.length ? `Write the copy for every chosen concept. Missing: ${missing.join(", ")}.` : null,
    unknown.length ? `These are not chosen concepts: ${unknown.join(", ")}. Use the ids in [CONCEPTS].` : null,
  ].filter(Boolean);
  if (fix.length) return { fix };

  const angleOf = (c) => angles.find((a) => norm(a.label) === norm(c.angle)) || null;
  const ordered = [...concepts].sort((a, b) => a.angle_index - b.angle_index || a.id.localeCompare(b.id));
  return {
    ads: ordered.map((c) => {
      const angle = angleOf(c);
      const copy = byId.get(c.id);
      return {
        angle: angle?.label || c.angle,
        angle_strategy: angle?.angle_strategy ?? null,
        buyer_reason: angle?.buyer_reason ?? null,
        awareness: angle?.awareness ?? null,
        hook: c.hook,
        primary_text: copy.primary_text,
        headline: copy.headline,
        description: copy.description,
        from_owner: Boolean(c.from_owner || angle?.from_owner),
        concept_id: c.id,
        ...pictureFields(imageChoiceFor(images, c.id)),
      };
    }),
  };
}
