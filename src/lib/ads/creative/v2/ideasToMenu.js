/**
 * The ad step's flat list (ideaSchema) as the menu record the rest of Blot reads: options, each
 * an argument holding its concepts. Pure.
 *
 * ⚠️ GROUPED BY THE ARGUMENT, IN THE ORDER IT FIRST APPEARS. The label is what results pool on
 * (creative_experiments.angle_id) and how a chosen concept finds its angle (adsFromConcepts),
 * so ads that make one argument share one option.
 */
import { RENDERS } from "./designSchema";
import { FORMATS, HOOK_TYPES, OFFER_KINDS } from "@/lib/ads/creative/creativeTags";
import { AWARENESS_STAGES } from "@/lib/ai/agents/blot/creativePhase/generation/frameworks";
import { META_CTAS } from "@/lib/ai/agents/blot/creativePhase/generation/singleAdSchema";

const norm = (v) => String(v || "").trim().toLowerCase().replace(/\s+/g, " ");
/** A sorting label snapped onto its list: "Chat Demo" is chat_demo, anything else is the fallback. */
const snap = (v, list, fallback) => {
  const key = norm(v).replace(/[\s-]+/g, "_");
  const upper = key.toUpperCase();
  return list.includes(key) ? key : list.includes(upper) ? upper : fallback;
};

export function ideaToConcept(ad) {
  // A picture build is drawn whole by the image model; anything else is laid out (renderV2Creative).
  const drawn = ad.build === "picture" && Boolean(ad.image_prompt);
  return {
    hook: String(ad.on_image_words || "").trim(),
    idea: ad.why_it_stops || ad.feel || "",
    // A campaign ad the writer marked as a carousel (ideaSchema menuAdSchema); its cards come at the build.
    design: { format: ad.format, picture: ad.picture, build: drawn ? "picture" : "layout", render: drawn ? "picture" : snap(ad.render, RENDERS, "designed"), image_prompt: drawn ? ad.image_prompt : null, photo: ad.photo ?? null, ...(ad.carousel === true && { carousel: true }) },
    // An off-list button is left null, so the build falls back to the objective's (ctaFor).
    draft: { headline: ad.headline, primary_text: ad.primary_text, description: ad.description, cta: snap(ad.cta, META_CTAS, null) },
    tags: {
      speaks_to: ad.who || null,
      picture: snap(ad.kind, FORMATS, "statement"),
      hook_type: snap(ad.hook_type, HOOK_TYPES, "bold_claim"),
      offer: snap(ad.offer, OFFER_KINDS, "none"),
    },
  };
}

function optionFor(ad) {
  const label = String(ad.argument || "").trim();
  return { label, argument: ad.why, buyer_reason: ad.why, awareness: snap(ad.awareness, AWARENESS_STAGES, null), angle_strategy: null, concepts: [] };
}

/** @returns {{ label, argument, buyer_reason, awareness, angle_strategy, concepts }[]} */
export function ideasToOptions(ads) {
  const byLabel = new Map();
  for (const ad of ads || []) {
    const key = norm(ad?.argument);
    if (!key) continue;
    if (!byLabel.has(key)) byLabel.set(key, optionFor(ad));
    byLabel.get(key).concepts.push(ideaToConcept(ad));
  }
  return [...byLabel.values()];
}

/**
 * The "Generate more" ads as add_angle_options takes them: new arguments become new angles, and
 * every ad becomes a concept under its argument's label.
 */
export function ideasToAdditions(ads, upNowLabels = []) {
  const known = new Set(upNowLabels.map(norm));
  const newAngles = [];
  const concepts = (ads || []).filter((ad) => norm(ad?.argument)).map((ad) => {
    const key = norm(ad.argument);
    if (!known.has(key)) {
      known.add(key);
      const { concepts: _c, ...angle } = optionFor(ad);
      newAngles.push(angle);
    }
    return { angle: String(ad.argument).trim(), ...ideaToConcept(ad) };
  });
  return { newAngles, concepts };
}
