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
 * ⚠️ CONVERGENCE IS UNREPORTABLE BELOW THREE RIVALS, AND TWO WAS NOT ENOUGH.
 * The floor used to be two, and a live two-rival run printed "Time saved · 2 of
 * 2" and "Ease of use · 2 of 2" under the words "most of the set already leads
 * here". With two rivals every angle is either 1/2 or 2/2, so both lists fire on
 * every angle and neither carries information — the arithmetic is right and the
 * finding is empty. Three is the smallest set where "most" excludes anybody.
 *
 * ⚠️ AN ANGLE NOBODY RUNS CANNOT BE COUNTED, ONLY GUESSED, so this never claims
 * one. What it reports is the angles a SINGLE rival is running while the rest do
 * not, which is a fact about the ads on screen. Whether that is an opening or a
 * dead end is the owner's call, and the copy has to leave it to them.
 */
export const MIN_RIVALS_FOR_CONVERGENCE = 3;

export function angleSplit(matrix = [], brandCount = 0) {
  const rivals = Number(brandCount) || 0;
  if (rivals < MIN_RIVALS_FOR_CONVERGENCE) return { crowded: [], lonely: [] };
  const crowded = matrix.filter((a) => a.brands.length >= 2 && a.brands.length * 2 >= rivals);
  const lonely = matrix.filter((a) => a.brands.length === 1);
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

/**
 * The offer ladder: what each rival puts on the table, and what nobody does.
 *
 * ⚠️ THE EMPTY ROWS ARE THE FINDING, WHICH IS WHY THIS RETURNS THEM. `offerTable`
 * above lists what advertisers wrote and drops anyone who wrote nothing, so a
 * category where NOBODY states a deal renders as an absent section — measured on
 * a live three-rival set of 21 ads with zero offers, which was the strongest
 * thing in the run. Every kind gets a row here whether or not anyone runs it.
 *
 * ⚠️ COUNTED OVER TAGGED ADS ONLY. Only the displayed slice is labelled, so an
 * untagged library ad has no opinion about offers and must not be read as "no".
 */
export const OFFER_ROWS = [
  { key: "discount", label: "Discount" },
  { key: "price", label: "Price shown" },
  { key: "guarantee", label: "Guarantee" },
  { key: "deadline", label: "Deadline" },
  { key: "free_shipping", label: "Free shipping" },
  { key: "bundle", label: "Bundle" },
  { key: "credential", label: "Licensed or certified" },
  { key: "proof", label: "Rating or proof" },
];

export function offerGrid(brands = []) {
  const list = (Array.isArray(brands) ? brands : []).map((b) => {
    const ads = (b.ads || []).filter(
      (a) => a?.angle || a?.hook || a?.offer || a?.offer_kinds?.length,
    );
    const kinds = new Set(ads.flatMap((a) => a?.offer_kinds || []));
    return { page_name: b.page_name, kinds, tagged: ads.length };
  });

  // Nothing tagged means nothing to say, rather than a grid of confident noes.
  if (!list.some((b) => b.tagged)) return null;

  const rows = OFFER_ROWS.map((r) => ({
    ...r,
    // The advertiser's own wording, when they gave one, for the tooltip.
    cells: list.map((b) => b.kinds.has(r.key)),
    count: list.filter((b) => b.kinds.has(r.key)).length,
  }));

  return {
    brands: list.map((b) => b.page_name),
    rows,
    // Rows nobody in the set runs, which is where an owner has no competition.
    empty: rows.filter((r) => r.count === 0).map((r) => r.label),
    tagged: list.reduce((n, b) => n + b.tagged, 0),
    /**
     * ⚠️ HOW MANY ADVERTISERS THE COLUMNS ACTUALLY REPRESENT. A live run drew
     * this grid for ONE rival and captioned it "those rows are empty across the
     * whole set" — a market claim about one company. The grid is still worth
     * drawing for one advertiser; the sentence underneath it is not the same
     * sentence, so the caller has to be able to tell.
     */
    rivals: list.filter((b) => b.tagged).length,
  };
}
