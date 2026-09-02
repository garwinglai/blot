/**
 * What the category sells on, counted from the ads on screen.
 *
 * ⚠️ THE MODEL LABELS, THIS COUNTS, AND THE SPLIT IS THE WHOLE POINT. Deciding
 * that an ad sells on durability is judgment and belongs to a model; deciding
 * that four of five rivals run that angle is arithmetic and must not. The same
 * rule the charts already follow — "nothing here is a score" — applied to the
 * one finding an owner is most likely to act on. A model asked for both would
 * hand back a count nobody can check against the ads underneath it.
 *
 * ⚠️ NOTHING HERE IS A PERFORMANCE READ. Meta publishes no spend, impressions or
 * click-through, so an angle's "strength" cannot be known. What CAN be known is
 * how many rivals run it and how long those ads have survived, and both are
 * checkable against the cards on the same page.
 */

import { runningDays } from "./groupByAdvertiser";

/** Same words, any casing or punctuation, are the same angle. */
export function angleKey(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .join(" ");
}

/**
 * Every angle running in the set, most-adopted first.
 *
 * ⚠️ RANKED BY HOW MANY RIVALS RUN IT, NOT BY AD COUNT. One brand running an
 * angle in twelve variations is one brand's bet; three brands running it
 * separately is what the category has converged on, and only the second is
 * evidence about the market. Ad count breaks ties.
 *
 * @param {Array} brands — the report's brands, whose ads may carry `angle`
 * @returns {Array<{name, key, brands: string[], ads: number, longestDays: number|null}>}
 */
export function angleMatrix(brands = [], now = Date.now()) {
  const byKey = new Map();

  for (const brand of Array.isArray(brands) ? brands : []) {
    for (const ad of brand?.ads || []) {
      const name = typeof ad?.angle === "string" ? ad.angle.trim() : "";
      if (!name) continue;
      const key = angleKey(name);
      if (!key) continue;
      if (!byKey.has(key)) {
        byKey.set(key, { name, key, brands: new Set(), ads: 0, longestDays: null });
      }
      const row = byKey.get(key);
      row.brands.add(brand.page_name);
      row.ads += 1;
      const days = runningDays(ad, now);
      if (days != null && (row.longestDays == null || days > row.longestDays)) {
        row.longestDays = days;
      }
    }
  }

  return [...byKey.values()]
    .map((r) => ({ ...r, brands: [...r.brands] }))
    .sort((a, b) => b.brands.length - a.brands.length || b.ads - a.ads);
}

/**
 * The two lists worth acting on: what the category has converged on, and what
 * only one rival is trying.
 *
 * ⚠️ "CROWDED" NEEDS MORE THAN ONE BRAND AND MORE THAN HALF THE SET. A two-brand
 * report would otherwise call every angle crowded the moment both ran it, which
 * is true and useless. Below two rivals there is no convergence to report.
 *
 * ⚠️ AN ANGLE NOBODY RUNS CANNOT BE COUNTED, ONLY GUESSED, so this never claims
 * one. What it reports is the angles a SINGLE rival is running while the rest do
 * not, which is a fact about the ads on screen. Whether that is an opening or a
 * dead end is the owner's call, and the copy has to leave it to them.
 */
export function angleSplit(matrix = [], brandCount = 0) {
  const rivals = Number(brandCount) || 0;
  const crowded = matrix.filter((a) => a.brands.length >= 2 && a.brands.length * 2 >= rivals);
  const lonely = matrix.filter((a) => a.brands.length === 1 && rivals >= 2);
  return { crowded, lonely };
}

/**
 * Every offer visible in the ads, per brand.
 *
 * ⚠️ DEDUPED CASE-INSENSITIVELY, BECAUSE THE MODEL COPIES THE AD'S OWN CASING.
 * It is told to report the deal in the ad's terms, so one brand running the same
 * promotion across four ads returns "Free Shipping" and "Free shipping" — an
 * exact-string Set keeps both and the row reads as two different offers.
 * Measured on a live five-brand run. The FIRST spelling wins, so the row still
 * shows the advertiser's own words rather than a lowercased version of them.
 *
 * ⚠️ AND ONLY CASING. "Free Shipping Over $100" and "Free Shipping Over $98" are
 * genuinely different offers and both belong on the page.
 */
export function offerTable(brands = []) {
  return (Array.isArray(brands) ? brands : [])
    .map((brand) => {
      const seen = new Map();
      for (const a of brand?.ads || []) {
        const offer = typeof a?.offer === "string" ? a.offer.trim() : "";
        if (!offer) continue;
        const key = offer.toLowerCase().replace(/\s+/g, " ");
        if (!seen.has(key)) seen.set(key, offer);
      }
      return { page_name: brand.page_name, offers: [...seen.values()] };
    })
    .filter((row) => row.offers.length);
}

/** How the category opens its ads, most common first. */
export function hookMix(brands = []) {
  const counts = new Map();
  for (const brand of Array.isArray(brands) ? brands : []) {
    for (const ad of brand?.ads || []) {
      const hook = typeof ad?.hook === "string" ? ad.hook.trim() : "";
      if (!hook) continue;
      const key = angleKey(hook);
      if (!key) continue;
      const row = counts.get(key) || { name: hook, key, ads: 0 };
      row.ads += 1;
      counts.set(key, row);
    }
  }
  return [...counts.values()].sort((a, b) => b.ads - a.ads);
}
