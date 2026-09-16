/**
 * Every ad in the strategy on record, as cards grouped by angle, with its copy exactly as
 * recorded.
 *
 * Blot writes ADS_MARKER where the ads belong and this fills it, on the stream and in the
 * saved message. The owner approves the words the build will use, never a retelling of
 * them, and every ad shows its hook, primary text, headline, offer and picture in one
 * place. Pure.
 */
import { adLabel } from "@/lib/ads/creative/adNumbering";
import { clean, fence, heading, join } from "./strategyDoc/docFormat";

export const ADS_MARKER = "{{ads}}";

function picture(ad, urls) {
  const url = ad.asset_id ? urls.get(ad.asset_id) || null : null;
  if (ad.creative_source === "owner_asset") return { text: "Your finished ad, run as it is", image_url: url };
  if (ad.creative_source === "owner_reference") return { text: `A new image based on ${ad.asset_id ? "your image" : "the Research ad you shared"}`, image_url: url };
  return { text: "A new image, made once you approve its prompt", image_url: null };
}

export function renderAdsBlock(ctx) {
  const strategy = ctx?.strategy;
  if (!strategy?.ads?.length) return "";
  const urls = new Map((ctx.sharedImages || []).map((i) => [i?.asset_id, i?.url]));
  const offer = strategy.offer;
  const keyOf = (ad) => ad.angle.trim().toLowerCase();
  const angles = new Map();
  strategy.ads.forEach((ad, i) => {
    const key = keyOf(ad);
    if (!angles.has(key)) angles.set(key, { name: clean(ad.angle), ads: [] });
    const offered = offer?.description && (offer.applies_to_ad_index == null || offer.applies_to_ad_index === i);
    angles.get(key).ads.push({
      label: adLabel(i),
      hook: clean(ad.hook),
      primary_text: clean(ad.primary_text),
      headline: clean(ad.headline),
      offer: offered ? clean(offer.description) : null,
      picture: picture(ad, urls),
      why: clean(ad.buyer_reason) || null,
    });
  });
  const n = strategy.ads.length;
  return join(
    heading(`The ${n} ${n === 1 ? "ad" : "ads"} we'll run`),
    clean(strategy.structure_why),
    fence("ads", { note: offer?.description ? null : "No offer. These ads run at full price.", angles: [...angles.values()] }),
  );
}
