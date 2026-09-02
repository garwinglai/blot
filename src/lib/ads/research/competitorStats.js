/**
 * What a competitor's ad library says about how they buy.
 *
 * ⚠️ PURE, AND COMPUTED OVER THE WHOLE LIBRARY RATHER THAN THE FIVE ADS SHOWN.
 * The panel displays five ads per brand, chosen for relevance to the search.
 * That is the right sample to LOOK at and the wrong one to COUNT: a brand
 * running eleven ads of which three are proven would report "3 of 5" off the
 * display slice. So these run on everything fetchAdvertiserAds returned, and only
 * the resulting numbers are stored. The ads array stays at five.
 *
 * ⚠️ NOTHING HERE IS A SCORE. Every number is a count or a date arithmetic
 * result the reader can check against the ads on screen and against the Ad
 * Library itself. Meta publishes no spend, no impressions and no click-through,
 * so anything that looked like performance would be invented — see
 * feedback_no_invented_scores. Run length is the only durability evidence that
 * exists, which is exactly why it gets its own chart.
 */

import { runningDays, mediaMix } from "./groupByAdvertiser";

/**
 * Where an ad sits on the evidence ladder.
 *
 * ⚠️ THESE ARE READ THRESHOLDS, NOT PERFORMANCE ONES, AND THE DIFFERENCE MATTERS.
 * We cannot see whether an ad works. We can see how long its owner has been
 * willing to keep paying for it, which is the only thing the Ad Library exposes
 * that resembles proof. So the buckets answer "how much should I trust this",
 * not "how well is it doing".
 *
 * 30 days: roughly the point an ad set clears Meta's learning phase at the spend
 * our avatar runs, so anything under it has not finished being measured by its
 * own owner either.
 *
 * 90 days: three consecutive months of somebody choosing not to turn it off,
 * through at least one creative-fatigue cycle. That is the point an agency starts
 * calling a concept durable rather than lucky.
 */
export const PROVEN_DAYS = 90;
export const BUILDING_DAYS = 30;

/** Which bucket one ad falls in. Null dates count as untested, not as proven. */
export function durabilityOf(ad, now = Date.now()) {
  const days = runningDays(ad, now);
  if (days == null) return "testing";
  if (days >= PROVEN_DAYS) return "proven";
  if (days >= BUILDING_DAYS) return "building";
  return "testing";
}

/**
 * One advertiser's numbers.
 *
 * `variations` is Meta's collation_count summed across the library: how many
 * near-identical copies of an ad the advertiser is running at once. It is the
 * closest thing to an investment signal the Ad Library gives away, and it is
 * still not spend — a brand running one concept in twelve variations is testing
 * that concept hard, and that is all it says.
 */
export function adStats(ads = [], now = Date.now()) {
  const list = Array.isArray(ads) ? ads : [];
  const durability = { proven: 0, building: 0, testing: 0 };
  for (const ad of list) durability[durabilityOf(ad, now)] += 1;

  const days = list.map((a) => runningDays(a, now)).filter((d) => d != null);

  return {
    live: list.length,
    formats: mediaMix(list),
    durability,
    longest_days: days.length ? Math.max(...days) : null,
    median_days: median(days),
    variations: list.reduce((sum, a) => sum + (a.variations || 0), 0),
  };
}

/**
 * The competitive set as one picture.
 *
 * ⚠️ SUMMED FROM THE PER-BRAND STATS, NEVER RECOMPUTED FROM THE DISPLAY ADS. The
 * brands carry stats over their full libraries; re-deriving here from `b.ads`
 * would silently fall back to the five shown and halve every count.
 */
export function marketStats(brands = []) {
  const list = (Array.isArray(brands) ? brands : []).filter((b) => b?.stats);
  if (!list.length) return null;

  const formats = { video: 0, image: 0, carousel: 0 };
  const durability = { proven: 0, building: 0, testing: 0 };
  let live = 0;
  let variations = 0;
  const longest = [];

  for (const { stats } of list) {
    live += stats.live || 0;
    variations += stats.variations || 0;
    for (const k of Object.keys(formats)) formats[k] += stats.formats?.[k] || 0;
    for (const k of Object.keys(durability)) durability[k] += stats.durability?.[k] || 0;
    if (stats.longest_days != null) longest.push(stats.longest_days);
  }

  return {
    brands: list.length,
    live,
    variations,
    formats,
    durability,
    longest_days: longest.length ? Math.max(...longest) : null,
    // What one competitor keeps live, so a reader can size their own slate
    // against a typical rival rather than against the whole category at once.
    median_live: median(list.map((b) => b.stats.live || 0)),
    dominant_format: dominant(formats),
  };
}

/** The format the category actually buys, when one clearly leads. */
export function dominant(formats = {}) {
  const ranked = Object.entries(formats).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return null;
  const total = ranked.reduce((s, [, n]) => s + n, 0);
  const [key, count] = ranked[0];
  // A plurality is not a verdict. Under half the slate, the honest read is that
  // the category is mixed, and saying otherwise would push a reader toward a
  // format their rivals have not actually committed to.
  return count / total >= 0.5 ? key : null;
}

function median(xs = []) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

/**
 * The format split as a phrase, because for most businesses it is not a chart.
 *
 * ⚠️ THIS REPLACED A BAR. The format mix rendered as its own stacked bar with a
 * legend and a caption, and on the first real business it drew a single segment
 * at 100% — a chart of one value, which is a stat wearing a chart's chrome. The
 * split only has a shape worth drawing when it is genuinely mixed, and by then a
 * phrase says it faster anyway: "all static images" and "mostly video" are the
 * two answers a reader needs, and neither of them needs an axis.
 */
export function formatHeadline(market) {
  const formats = market?.formats;
  if (!formats) return null;
  const total = (formats.video || 0) + (formats.image || 0) + (formats.carousel || 0);
  if (!total) return null;

  const NAMES = { video: "video", image: "static images", carousel: "carousels" };
  const [key, count] = Object.entries(formats).sort((a, b) => b[1] - a[1])[0];
  const share = Math.round((count / total) * 100);

  if (share === 100) return { value: `All ${NAMES[key]}`, detail: onlyOther(key) };
  if (share >= 50) return { value: `Mostly ${NAMES[key]}`, detail: `${share}% of the slate` };
  return { value: "Mixed formats", detail: "no clear default" };
}

/** What a category running one format exclusively is NOT running. */
function onlyOther(key) {
  return key === "video" ? "no statics at all" : "no video at all";
}

/**
 * How long a run of days is, said the way the evidence supports.
 *
 * ⚠️ ROUNDED DOWN TO THE UNIT THAT IS TRUE. "14 months" from a start date we
 * trust to the day is false precision on a number Meta itself only reports as a
 * start; "over a year" is the claim the data actually supports. Same rule the ad
 * card uses on its own run time.
 */
export function runLength(days) {
  if (days == null || !Number.isFinite(days)) return null;
  if (days < 45) return `${days}d`;
  if (days < 365) return `${Math.floor(days / 30)}mo`;
  return "over a year";
}

/**
 * The durability facts for one brand, as short phrases.
 *
 * ⚠️ THE MEDIAN IS THE ONE NOBODY ELSE SHOWS, AND IT IS THE STRATEGIST'S NUMBER.
 * "Longest 8mo" says a concept survived; "half under 12d" says how fast they
 * cycle everything else, which is the difference between a rival who found one
 * winner and sat on it and a rival testing hard every week. adStats has computed
 * it since the beginning and nothing has ever drawn it.
 *
 * ⚠️ VARIATIONS IS AN INVESTMENT SIGNAL, NOT A SPEND FIGURE. It counts the
 * near-identical copies Meta groups together — a brand running one concept in
 * twelve variations is testing that concept hard, and that is all it says.
 * Nothing here is a performance number, because Meta publishes none.
 */
export function durabilityFacts(stats) {
  if (!stats) return [];
  const out = [];
  const longest = runLength(stats.longest_days);
  if (longest) out.push(`longest ${longest}`);
  const median = runLength(stats.median_days);
  // Only when it differs from the longest — repeating one number as two facts
  // reads as two findings.
  if (median && stats.median_days !== stats.longest_days) out.push(`half under ${median}`);
  if (stats.variations > 0) {
    out.push(`${stats.variations} variation${stats.variations === 1 ? "" : "s"}`);
  }
  return out;
}
