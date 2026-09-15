/**
 * Every ad in the strategy on record, grouped by angle, with its copy exactly as recorded.
 *
 * Blot writes ADS_MARKER where the ads belong in the blueprint and this fills it, on the
 * stream and in the saved message. The owner approves the words the build will use,
 * never a retelling of them, and every ad shows its hook, primary text, headline and
 * offer in one place. Pure.
 */
import { adLabel } from "@/lib/ads/creative/adNumbering";
import { stripBannedFromText } from "@/lib/ai/shared/voicePrimitives";
import { currentStrategy } from "../strategy/strategyRecord";

export const ADS_MARKER = "{{ads}}";

function pictureLine(ad, urls) {
  const url = ad.asset_id ? urls.get(ad.asset_id) : null;
  const thumb = url ? ` ![thumb:your image](${url})` : "";
  if (ad.creative_source === "owner_asset") return `- Picture: your finished ad, run as it is${thumb}`;
  if (ad.creative_source === "owner_reference") return `- Picture: made from ${ad.asset_id ? "your image" : "the Research ad you shared"}${thumb}`;
  return null;
}

function adLines(ad, index, offer, urls) {
  const offered = offer?.description && (offer.applies_to_ad_index == null || offer.applies_to_ad_index === index);
  return [
    `**${adLabel(index)}**`,
    `- Hook: ${stripBannedFromText(ad.hook)}`,
    `- Primary text: ${stripBannedFromText(ad.primary_text)}`,
    `- Headline: ${stripBannedFromText(ad.headline)}`,
    offered ? `- Offer: ${stripBannedFromText(offer.description)}` : null,
    pictureLine(ad, urls),
    "",
  ].filter((line) => line !== null);
}

export function renderAdsBlock(strategyRecord, { sharedImages = [] } = {}) {
  const strategy = currentStrategy(strategyRecord)?.strategy;
  if (!strategy?.ads?.length) return "";
  const urls = new Map((sharedImages || []).map((i) => [i?.asset_id, i?.url]));
  const angleOf = (ad) => ad.angle.trim().toLowerCase();
  const angles = new Map();
  strategy.ads.forEach((ad) => { if (!angles.has(angleOf(ad))) angles.set(angleOf(ad), ad.angle.trim()); });

  const lines = strategy.offer?.description ? [] : ["No offer on these ads.", ""];
  [...angles].forEach(([key, name], n) => {
    lines.push(`**Angle ${n + 1}: ${name}**`, "");
    strategy.ads.forEach((ad, i) => { if (angleOf(ad) === key) lines.push(...adLines(ad, i, strategy.offer, urls)); });
  });
  return lines.join("\n").trim();
}
