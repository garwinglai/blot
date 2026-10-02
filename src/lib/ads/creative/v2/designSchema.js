/**
 * The two routes a v2 ad renders by, and the most words its picture carries.
 *
 * ⚠️ `render` IS THE ROUTE, NOT A STYLE. Photographs of people and products come out best
 * from the image model; numbers, charts, comparisons and product demos come out best set in
 * HTML by code, where every letter is real type (owner read of the 2026-09-29 experiment).
 *
 * What an ad is written as lives in ideaSchema; this file keeps only what the render reads.
 */
export { FORMATS } from "@/lib/ads/creative/creativeTags";

export const RENDERS = Object.freeze(["photo", "designed"]);

/** The most words that may sit on the picture. The owner's rule: a picture says the rest. */
export const MAX_IMAGE_WORDS = 8;
