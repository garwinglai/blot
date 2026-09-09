/**
 * A software business has ONE product, and it is a screen.
 *
 * ⚠️ THIS EXISTS BECAUSE scrapeSiteProducts RETURNS NOTHING FOR SOFTWARE, and
 * that emptiness was the root of bad SaaS ads. That scraper asks a storefront API
 * for a catalogue and then crawls for `/product/` links; a SaaS answers neither,
 * so the tutorial scan wrote no product row, no `assets.product_id`, and nothing
 * real was ever attached to the business. Every interface in every SaaS ad was
 * therefore INVENTED by the image model, because there was nothing to invent
 * from. Measured 2026-09-09: "screenshot" had been assigned as an asset category
 * zero times across the whole database.
 *
 * ⚠️ ONE PRODUCT, NOT TEN. A SaaS's plan tiers are prices for the same product,
 * and rows for "Starter / Pro / Enterprise" would be three copies of one thing
 * competing for the same picture. The product is the software; the tiers are what
 * the owner types into the price field.
 *
 * ⚠️ THE PICTURE IS THE POINT. Without it this is a bare row and the ad path is
 * no better off, so the image search is not optional decoration here — it is the
 * reason the function runs. classifyImages picks it, and it only knows a
 * screenshot is a product shot when it is told the business sells software, which
 * is why the business type is passed through rather than inferred downstream.
 *
 * ⚠️ NO MODEL CALL FOR THE PRICE, same rule scrapeSiteProducts documents. A
 * pricing page has a monthly figure, an annual figure and a strikethrough, and
 * guessing which one is the price is how a fabricated number ends up under every
 * break-even Blot reports. It comes back null and the owner fills it in.
 */

import { scrapePage } from "@/services/scraping/firecrawl";
import { classifyImages } from "@/lib/ai/agents/brand/imageClassification";

/**
 * The order a picture is preferred in when no screenshot was found.
 *
 * A software site that showed the classifier no interface at all is usually a
 * services-shaped landing page, and its hero is still a truer picture of the
 * business than nothing. "product" outranks "hero" because a software company
 * that does have a physical thing (a device, a printed report) leads with it.
 */
const FALLBACK_CATEGORIES = ["product", "hero", "lifestyle"];

/**
 * ⚠️ ONE SECOND PAGE, AND ONLY WHEN THE HOMEPAGE SHOWED NO INTERFACE.
 *
 * Measured 2026-09-09 across three real software sites: Linear and PostHog both put a
 * product screenshot in the homepage hero and were answered on page one. The third put
 * no interface on its homepage at all, so a site whose product lives behind a login has
 * to be looked for somewhere other than the front page or it gets a bare row.
 *
 * ⚠️ THE PICTURE DOES NOT HAVE TO BE AN INTERFACE. For software that MAKES something a
 * customer can see, a gallery of the finished work is the product shot — the classifier
 * marks those "product" — and finding one of those ends the search as surely as a
 * screenshot does. That is why the stop condition below is "a picture of the product or
 * its output", not "a screenshot".
 *
 * ⚠️ A CEILING OF TWO PAGES, against thirteen on the catalogue branch. A 404 on
 * /features is the normal answer for a site that has none and costs nothing, because
 * recordScrapeUsage only fires on a page that came back. The loop stops at the first
 * path that yields an interface, not the first path it tries — the same distinction
 * that was once a bug in scrapeSiteProducts' catalogue search.
 */
const PRODUCT_PAGE_PATHS = ["/product", "/features", "/platform"];

/**
 * @param {string} url the site to read
 * @param {object} ctx what the classifier needs to recognise a product shot
 * @param {string} [ctx.businessName]
 * @param {string} [ctx.industry]
 * @param {string} [ctx.description]
 * @returns {Promise<{title, description, imageUrl, url, priceCents}|null>}
 */
export async function scrapeSoftwareProduct(url, { businessName, industry, description } = {}) {
  if (!url) return null;

  let page;
  try {
    page = await scrapePage(url, { screenshot: false, images: true, html: false });
  } catch (err) {
    console.error("[scrapeSoftwareProduct] homepage read failed:", err?.message);
    return null;
  }

  const title = businessName || page?.metadata?.title || null;
  // A row with no name is worse than no row: it shows up in the Products panel as
  // a blank line the owner cannot act on, and the campaign builder would carry it.
  if (!title) return null;

  const product = {
    title,
    description: description || page?.metadata?.description || null,
    url,
    priceCents: null,
    imageUrl: null,
  };

  // ⚠️ TWELVE, NOT EIGHT. A software site yields few usable pictures, and this is the one
  // call that decides whether the business ever gets one — a tight cap here is how a real
  // interface ends up ranked eleventh and dropped. The vision call is already paid for.
  const context = { business_name: businessName, industry, description, maxImages: 12 };

  const fromHome = await bestPictureOn(page?.images, context);
  if (fromHome.best) {
    product.imageUrl = fromHome.best;
    return product;
  }

  /**
   * The homepage showed neither the interface nor the work it produces. Spend ONE more
   * page looking, because a row with no picture leaves the ad path exactly where it was.
   */
  for (const path of PRODUCT_PAGE_PATHS) {
    let target;
    try {
      target = new URL(path, url).href;
    } catch {
      continue;
    }
    let deeper;
    try {
      deeper = await scrapePage(target, { screenshot: false, images: true, html: false });
    } catch {
      // A 404 on /features is the normal answer for a site that has none.
      continue;
    }
    const found = await bestPictureOn(deeper?.images, context);
    if (found.best) {
      product.imageUrl = found.best;
      return product;
    }
    // The page answered and showed nothing either. One extra page is the budget, so stop
    // here rather than working down the list.
    if (deeper?.images?.length) break;
  }

  // Nothing of the product anywhere we looked. The homepage's best stand-in beats nothing.
  product.imageUrl = fromHome.fallback;
  return product;
}

/**
 * Classify one page's images and report two answers separately: a picture OF THE PRODUCT
 * — its interface, or the work it produces — and the best stand-in if there wasn't one.
 * Keeping them apart is what lets the caller spend a second page on something real rather
 * than settling for a hero illustration it already had.
 */
async function bestPictureOn(candidates, context) {
  const none = { best: null, fallback: null };
  if (!candidates?.length) return none;

  let images = [];
  try {
    ({ images } = await classifyImages(candidates, context));
  } catch (err) {
    // A product row with no picture is still a product, and the owner can drop one on
    // it. Losing the row over a failed vision call would be the worse trade.
    console.error("[scrapeSoftwareProduct] image classification failed:", err?.message);
    return none;
  }

  return {
    // "screenshot" is the interface; "product" for a software business is what the
    // product MADE, which is the stronger shot whenever the product makes something.
    best: images.find((i) => i.category === "screenshot")?.url
      || images.find((i) => i.category === "product")?.url
      || null,
    fallback: pickProductPicture(images),
  };
}

/**
 * The interface shot, or the best stand-in for one.
 *
 * classifyImages already sorted by relevance, so within a category the first hit
 * is the strongest one the model saw.
 */
function pickProductPicture(images = []) {
  const shot = images.find((i) => i.category === "screenshot");
  if (shot?.url) return shot.url;

  for (const category of FALLBACK_CATEGORIES) {
    const match = images.find((i) => i.category === category);
    if (match?.url) return match.url;
  }
  return null;
}
