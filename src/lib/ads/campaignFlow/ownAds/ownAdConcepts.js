/**
 * What the owner provided, as concepts, so the build treats them exactly like Blot's own.
 *
 * A picture they run as it is carries what the vision read saw (describeProvidedImages): what
 * it argues and what kind of ad it is, so the owner is never asked to label their own ads. A
 * reference or a description is only their picture: Blot writes its angle, hook and tags at the
 * build (owner_ideas), the same way it writes up an idea they typed into the picker. Ids are
 * "y1", "y2" (your ad 1), which cannot collide with the picker's "1a". Pure.
 */
import { ownAdItems } from "./ownAdsRecord";

/** A read's label without the em dashes and semicolons UI copy never carries. Pure. */
const plainLabel = (text) => String(text || "").replace(/\s*[—;]\s*/g, ", ").replace(/,\s*,/g, ",").trim();

const USE_WORDS = { remake_for_product: "copying its layout", inspiration: "borrowing its idea" };

/**
 * Each provided item with what is known about its picture: its name and thumbnail, and for a
 * shared picture, the vision read. What the count step shows and what a drop can name.
 */
export function ownAdsShared(ownAds, research) {
  const creatives = research?.sections?.creatives || {};
  const byId = new Map((creatives.shared || []).map((c) => [c.asset_id, c]));
  return ownAdItems(ownAds).map((item) => {
    const pic = item.asset_id ? byId.get(item.asset_id) || {} : {};
    const ref = Number.isInteger(item.reference_index) ? (creatives.references || [])[item.reference_index] || {} : {};
    const name = pic.name || (item.source === "describe" ? null : Number.isInteger(item.reference_index) ? `Research ad ${item.reference_index + 1}` : null);
    return { ...pic, ...item, name, url: pic.url || ref.url || null, shows: pic.shows || (item.source === "describe" ? item.description : null) };
  });
}

export function ownAdConcepts(ownAds, research) {
  return ownAdsShared(ownAds, research).map((c, i) => {
    const base = {
      id: `y${i + 1}`, key: c.key, angle_index: -1, from_owner: true, source: c.source,
      asset_id: c.asset_id || null, kind: c.kind || null, name: c.name || null, url: c.url || null,
    };
    if (c.source === "own_ad") {
      return {
        ...base,
        // The argument it makes, as the read saw it. What it shows stands in when the read found
        // no argument (a photo rather than a finished ad).
        // Shown as the ad's name in their editor, so no machine dash or semicolon (UI copy rule).
        angle: plainLabel(c.argues || c.shows) || "Your ad",
        angle_strategy: c.angle_strategy || null,
        hook: c.words || null,
        idea: c.shows || null,
        tags: c.tags || null,
        dated_claims: c.dated_claims || null,
      };
    }
    const idea = c.source === "describe"
      ? c.description
      : `their reference${c.name ? ` "${c.name}"` : ""}${c.shows ? `, which shows ${c.shows}` : ""}, ${USE_WORDS[c.use] || USE_WORDS.inspiration}`;
    return {
      ...base, angle: null, hook: null, idea, tags: null, needs_writing: true,
      reference_index: c.reference_index ?? null, use: c.use || null, description: c.description || null,
    };
  });
}
