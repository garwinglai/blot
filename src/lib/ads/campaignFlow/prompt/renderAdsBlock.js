/**
 * Every ad in the strategy on record, grouped by angle, with its copy exactly as recorded.
 *
 * Blot writes ADS_MARKER where the ads belong and this fills it, on the stream and in the
 * saved message. The owner approves the words the build will use, never a retelling of
 * them: hook, primary text, headline, offer and which picture it runs. Pure.
 */
import { adLabel } from "@/lib/ads/creative/adNumbering";
import { clean, fence, join } from "./strategyDoc/docFormat";

export const ADS_MARKER = "{{ads}}";

function picture(ad, urls) {
  const url = ad.asset_id ? urls.get(ad.asset_id) || null : null;
  if (ad.creative_source === "owner_asset") return { text: "your finished ad, run as it is", image_url: url };
  if (ad.creative_source === "owner_reference") return { text: `a new image based on ${ad.asset_id ? "your image" : "the Research ad you shared"}`, image_url: url };
  return { text: "a new image, made once you approve its prompt", image_url: null };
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
    });
  });
  const n = strategy.ads.length;
  return join(
    fence("ads", { title: `The ${n} ${n === 1 ? "ad" : "ads"} we'll run`, angles: [...angles.values()] }),
    clean(strategy.structure_why),
  );
}
