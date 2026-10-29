/**
 * Build asset_feed_spec for DCO (Dynamic Creative Optimization).
 *
 * Meta DCO takes component arrays and tests every combination:
 * 5 images x 5 headlines x 5 descriptions x 3 CTAs = 375 combos.
 *
 * @see https://developers.facebook.com/docs/marketing-api/dynamic-creative/
 *
 * @param {Object} params
 * @param {Array} params.generatedAds - Ads with image_url (launch rows, pushRows.buildPushRows)
 * @param {Array} params.experiments - Creative experiments with headlines/primary_text/ctas/descriptions
 * @param {string} params.landingPageUrl - Destination URL
 * @param {string} params.ctaType - Default CTA type (SHOP_NOW, SIGN_UP, etc.)
 * @param {string} params.pageId - Facebook Page ID (required for DCO)
 * @returns {{ assetFeedSpec: Object, objectStorySpec: Object }}
 */
export function buildAssetFeedSpec({ generatedAds, experiments, landingPageUrl, ctaType, pageId }) {
  const images = [];
  const bodies = [];
  const titles = [];
  const descriptions = [];
  const seen = { images: new Set(), bodies: new Set(), titles: new Set(), descriptions: new Set() };

  // Collect images from generated ads (deduplicated). Prefer the durable Meta image_hash
  // (cached by ensureMetaImageHashes) over the transient URL, which Meta may fail to download.
  for (const ad of (generatedAds || [])) {
    if (ad.image_url && !seen.images.has(ad.image_url)) {
      seen.images.add(ad.image_url);
      images.push(ad.metadata?.meta_image_hash ? { hash: ad.metadata.meta_image_hash } : { url: ad.image_url });
    }
  }

  // Collect text components from experiments (deduplicated).
  for (const exp of (experiments || [])) {
    const texts = Array.isArray(exp.primary_text) ? exp.primary_text : [];
    const heads = Array.isArray(exp.headlines) ? exp.headlines : [];
    const descs = Array.isArray(exp.descriptions) ? exp.descriptions : [];

    // creative_experiments arrays hold { text, rationale } option objects
    // — unwrap to plain strings before sending to Meta.
    const asString = (v) => (typeof v === "string" ? v : v?.text || "");
    for (const opt of texts) {
      const text = asString(opt);
      if (text && !seen.bodies.has(text)) {
        seen.bodies.add(text);
        bodies.push({ text });
      }
    }
    for (const opt of heads) {
      const h = asString(opt);
      if (h && !seen.titles.has(h)) {
        seen.titles.add(h);
        titles.push({ text: h });
      }
    }
    for (const opt of descs) {
      const d = asString(opt);
      if (d && !seen.descriptions.has(d)) {
        seen.descriptions.add(d);
        descriptions.push({ text: d });
      }
    }
  }

  // Meta requires at least 1 body and 1 title for DCO
  if (bodies.length === 0) bodies.push({ text: "Learn more" });
  if (titles.length === 0) titles.push({ text: "See details" });

  // Meta limits: images 1-10, bodies 1-5, titles 1-5, descriptions 1-5
  const assetFeedSpec = {
    images: images.slice(0, 10),
    bodies: bodies.slice(0, 5),
    titles: titles.slice(0, 5),
    ...(landingPageUrl && { link_urls: [{ website_url: landingPageUrl }] }),
    call_to_action_types: [ctaType],
  };

  if (descriptions.length > 0) {
    assetFeedSpec.descriptions = descriptions.slice(0, 5);
  }

  // DCO requires a minimal object_story_spec with page_id
  const objectStorySpec = { page_id: pageId };

  return { assetFeedSpec, objectStorySpec };
}
