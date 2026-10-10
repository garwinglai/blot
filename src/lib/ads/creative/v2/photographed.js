/**
 * Whether every ad for this business is built on a photograph. Pure.
 *
 * ⚠️ A PRODUCT OR A SERVICE IS PHOTOGRAPHED, EVERY AD (owner call 2026-10-10). Three production
 * tests on a chocolate brand: the idea drawn from a photograph ran as an ad, the two set entirely in
 * HTML ran as infographics (an ingredient wall, no chocolate in frame). Only software keeps the
 * all-type route, since its picture really is a screen.
 *
 * Off when the brand kit says nothing about the business: a guess here would send back good ads.
 */
import { resolveBusinessType } from "@/lib/ads/business/businessType";

export function photographsEveryAd(research) {
  const business = research?.sections?.brand?.business;
  if (!business?.industry && !business?.description) return false;
  return !["saas", "app"].includes(resolveBusinessType({ industry: business.industry, description: business.description }));
}

/** The brief's line for a business that is photographed, or null. */
export function photoLine(research) {
  return photographsEveryAd(research)
    ? "[THE PICTURE] This business sells something people can see, so every ad is built on a photograph: photo always describes one, and any words, list or comparison is set over or beside it."
    : null;
}

/** An ad with no photograph, for a business whose every ad needs one. */
export function withoutPhotograph(items, research, name) {
  if (!photographsEveryAd(research)) return [];
  return items.flatMap((item, i) => (item?.photo ? [] : [
    `${name(i)} has no photograph. This business sells something people can see, so describe the photo it is built on, and set any words, list or comparison over or beside it.`,
  ]));
}
