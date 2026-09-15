/**
 * What the ads' own words get wrong, for any business.
 *
 * A price in the copy has to be the product's price. And each angle has to argue its own
 * case: when Blot's own copy repeats a sentence in ads of different angles, those angles
 * end on the same argument and the test can't tell them apart, so it goes back to be
 * rewritten before the owner sees it. A call to action or the offer's terms are expected
 * to repeat, and the owner's own words stand. Pure.
 */
import { adLabelList } from "@/lib/ads/creative/adNumbering";

const MONTHLY_PRICE = /\$(\d[\d,]*(?:\.\d{2})?)\s*(?:\/\s*mo(?:nth)?\b|a month|per month)/gi;
const CALL_TO_ACTION = /^(start|try|book|shop|get|sign up|order|buy|join|claim|download|learn more|see|call|grab)\b/;
const TERMS = /\b(free|trial|shipping|returns?|refunds?|guarantee\w*|cancel\w*|discount|off|code)\b/;

const normal = (text) => ` ${String(text || "").toLowerCase().replace(/[^a-z0-9$%' ]+/g, " ").replace(/\s+/g, " ").trim()} `;
const words = (key) => key.trim().split(" ").length;

/** A monthly price in the copy that isn't the subscription's price. */
export function wrongPrices(strategy, product) {
  const price = product?.type === "subscription" ? Number(String(product.price_display || "").replace(/[^\d.]/g, "")) : null;
  if (!(price > 0)) return [];
  return [...new Set(strategy.ads.flatMap((ad, i) => [...`${ad.hook} ${ad.primary_text} ${ad.headline}`.matchAll(MONTHLY_PRICE)]
    .map((m) => Number(m[1].replace(/,/g, "")))
    .filter((said) => said !== price)
    .map((said) => `Ad ${i + 1}'s copy says $${said} a month, but ${product.title || "the product"} is ${product.price_display} a month. Use that price or leave the price out.`)))];
}

/** Whole sentences of 3+ words that Blot's copy repeats across ads of different angles. */
export function repeatedLines(strategy) {
  const ads = strategy.ads || [];
  const texts = ads.map((ad) => normal(ad.primary_text));
  const lines = new Map();
  ads.forEach((ad) => {
    for (const sentence of String(ad.primary_text || "").split(/(?<=[.!?])\s+/)) {
      const key = normal(sentence);
      if (words(key) >= 3 && !key.includes("$") && !CALL_TO_ACTION.test(key.trim()) && !TERMS.test(key)) lines.set(key, sentence.trim().replace(/[.!?,;:]+$/, ""));
    }
  });

  return [...lines.entries()].flatMap(([key, line]) => {
    const found = texts.map((t, i) => (t.includes(key) ? i : null)).filter((i) => i !== null);
    const angles = new Set(found.map((i) => normal(ads[i].angle)));
    if (angles.size < 2 || found.some((i) => ads[i].from_owner)) return [];
    return [`"${line}" is in ${adLabelList(found)}, which argue different angles, so they end on the same argument. Keep it in the ad whose angle it serves and give the others their own.`];
  });
}
