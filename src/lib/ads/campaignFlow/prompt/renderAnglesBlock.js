/**
 * [ADS]: the set on record, so a turn works on the ads that exist rather than on Blot's
 * memory of writing them.
 *
 * ⚠️ WITHOUT THIS THE STEP NEVER CLOSES. A tool result dies at the end of its turn, so on
 * the turn the owner says "looks good" Blot has no record of having written anything and
 * writes a second set — which is a different set, and the owner is asked to approve
 * again, forever. Same failure and same remedy as [RESEARCH] and [STRATEGY].
 *
 * Ads are listed by position, because that is their identity: Ad 1 is index 0. They are
 * grouped under their angle, because the ANGLE is what the owner agreed — an angle can
 * carry more than one ad, and a flat list of ads hides which ads are arguing the same
 * case, which is the one thing this step is deciding.
 *
 * ⚠️ THIS IS THE RECORD, NOT THE MESSAGE. It carries every field so a later turn can build
 * from it and answer questions about it. What the owner is shown at this step is the
 * angles alone — see the ads brief. Pure.
 */
import { currentAngles, anglesAgreed, creativeDrafts } from "../angles/anglesRecord";
import { adLabel, adLabelList } from "@/lib/ads/creative/adNumbering";

/**
 * The set as ANGLES with their ads under them, which is how it was agreed and how the
 * owner reads it. An angle is its label; the ads carrying it are listed by position, so
 * "Angle 2's second ad" and "Ad 4" are the same ad and a revision can name either.
 */
function angleSections(ads = [], thumbs, drafts = {}) {
  const order = [];
  const groups = new Map();
  ads.forEach((ad, i) => {
    const key = String(ad.angle || "").trim().toLowerCase();
    if (!groups.has(key)) { groups.set(key, []); order.push(key); }
    groups.get(key).push(i);
  });

  return order.map((key, n) => {
    const indexes = groups.get(key);
    const lead = ads[indexes[0]];
    return [
      `Angle ${n + 1}: ${lead.angle} (${lead.angle_strategy}) — ${adLabelList(indexes)}`,
      `  why this buyer acts: ${lead.buyer_reason}`,
      ...indexes.map((i) => adLines(ads[i], i, thumbs, drafts[i])),
    ].join("\n");
  });
}

function adLines(ad, i, thumbs, draft) {
  const url = ad.asset_id ? thumbs.get(ad.asset_id) : null;
  const picture = ad.creative_source === "owner_asset" ? `their finished ad (asset ${ad.asset_id})`
    : ad.creative_source === "owner_reference" ? `a new picture from their ${ad.asset_id ? `image (asset ${ad.asset_id})` : "Research reference"}`
      : "a new picture, designed from this angle when it renders";
  return [
    `  - ${adLabel(i)} (ad_index ${i}, ${ad.awareness})${ad.from_owner ? ", the owner's own idea" : ""}`,
    `    hook: ${ad.hook}`,
    `    primary text: ${ad.primary_text}`,
    `    headline: ${ad.headline}`,
    ad.description ? `    description: ${ad.description}` : null,
    `    picture: ${picture}`,
    url ? `    thumbnail url: ${url}` : null,
    ad.picture_direction ? `    the owner asked for: ${ad.picture_direction}` : null,
    draft?.overlay_text ? `    words going ON the picture: ${draft.overlay_text}` : null,
    // ⚠️ THE PROMPT THAT WILL ACTUALLY RUN, not a description of it. It is written onto the
    // box as approved_scene at build and used verbatim, so an edit here is an edit to the
    // picture. Carried in full: a summary would be a different instruction.
    draft?.image_prompt ? `    image prompt (this exact text makes the picture):\n      ${draft.image_prompt.replace(/\n/g, "\n      ")}` : null,
  ].filter(Boolean).join("\n");
}

export function renderAnglesBlock(record, { sharedImages = [] } = {}) {
  const version = currentAngles(record);
  if (!version) return "";
  const thumbs = new Map((sharedImages || []).map((i) => [i?.asset_id, i?.url]).filter(([id, url]) => id && url));

  return [
    `[ADS] Version ${version.n}, written ${version.at}. ${anglesAgreed(record)
      ? `The owner agreed to these ("${record.agreed_owner_said || "go"}"), so they are what gets built.`
      : "Waiting on the owner. These are already written and shown, so do not write them again."} This is what is on file, not a list to print: the owner is shown the angles, with each angle's ads under it as hooks only.`,
    version.change_summary ? `Changed from the last version: ${version.change_summary}` : null,
    angleSections(version.ads, thumbs, creativeDrafts(record)).join("\n\n"),
  ].filter(Boolean).join("\n\n");
}
