/**
 * [ADS]: the set on record, so a turn works on the ads that exist rather than on Blot's
 * memory of writing them.
 *
 * ⚠️ WITHOUT THIS THE STEP NEVER CLOSES. A tool result dies at the end of its turn, so on
 * the turn the owner says "looks good" Blot has no record of having written anything and
 * writes a second set — which is a different set, and the owner is asked to approve
 * again, forever. Same failure and same remedy as [RESEARCH] and [STRATEGY].
 *
 * Ads are listed by position, because that is their identity: Ad 1 is index 0.
 *
 * ⚠️ THIS IS THE RECORD, NOT THE MESSAGE. It carries every field so a later turn can build
 * from it and answer questions about it. What the owner is shown at this step is the
 * angles alone — see the ads brief. Pure.
 */
import { currentAngles, anglesAgreed } from "../angles/anglesRecord";

function adLines(ads = [], thumbs) {
  return ads.map((ad, i) => {
    const url = ad.asset_id ? thumbs.get(ad.asset_id) : null;
    const picture = ad.creative_source === "owner_asset" ? `their finished ad (asset ${ad.asset_id})`
      : ad.creative_source === "owner_reference" ? `a new picture from their ${ad.asset_id ? `image (asset ${ad.asset_id})` : "Research reference"}`
        : "a new picture, designed from this angle when it renders";
    return [
      `- Ad ${i + 1} (ad_index ${i})${ad.from_owner ? ", the owner's own idea" : ""}: ${ad.angle} (${ad.angle_strategy}, ${ad.awareness})`,
      `  why this buyer acts: ${ad.buyer_reason}`,
      `  hook: ${ad.hook}`,
      `  primary text: ${ad.primary_text}`,
      `  headline: ${ad.headline}`,
      `  picture: ${picture}`,
      url ? `  thumbnail url: ${url}` : null,
      ad.picture_direction ? `  the owner asked for: ${ad.picture_direction}` : null,
    ].filter(Boolean).join("\n");
  });
}

export function renderAnglesBlock(record, { sharedImages = [] } = {}) {
  const version = currentAngles(record);
  if (!version) return "";
  const thumbs = new Map((sharedImages || []).map((i) => [i?.asset_id, i?.url]).filter(([id, url]) => id && url));

  return [
    `[ADS] Version ${version.n}, written ${version.at}. ${anglesAgreed(record)
      ? `The owner agreed to these ("${record.agreed_owner_said || "go"}"), so they are what gets built.`
      : "Waiting on the owner. These are already written and shown, so do not write them again."} This is what is on file, not a list to print: the owner is shown the angles and hooks only.`,
    version.change_summary ? `Changed from the last version: ${version.change_summary}` : null,
    adLines(version.ads, thumbs).join("\n"),
  ].filter(Boolean).join("\n\n");
}
