/**
 * A landing page's load time, measured once and reused everywhere.
 *
 * ⚠️ THE MEASUREMENT TAKES 17-35 SECONDS AND NOBODY WILL WAIT THAT LONG. That
 * single fact is why speed only ever surfaced in the Analyze report, the one
 * place a long wait was tolerable — and even there it missed about half the time.
 * Chat could not answer "is my page slow", and the pre-launch check could not warn
 * anyone BEFORE they spent money, which is when the answer is worth most.
 *
 * ⚠️ GOOGLE'S OWN CACHE IS NOT A SUBSTITUTE. Back-to-back calls return in under
 * 200ms, which looks like durable caching and is not: probed at 60s, 120s, 300s
 * and 600s after a cold run, every one paid full price again (26.3s, 17.6s,
 * 23.1s, 30.3s). A module-level cache does not survive across serverless
 * instances either. A row is the only warm path that actually holds.
 *
 * STALE IS SERVED, NEVER WAITED ON. A page's load profile does not move hour to
 * hour, so a reading from yesterday is worth far more than a spinner. A stale row
 * is returned immediately and refreshed behind the caller.
 *
 * ⚠️ WITH ONE EXCEPTION, AND IT IS THE WHOLE POINT: Reanalyze. Telling someone
 * their page is slow only pays off if they can fix it and confirm the fix. Serving
 * them yesterday's number at that moment would say their work did nothing, so an
 * explicit re-check ignores the cache and measures for real. See readSpeed's
 * `forceFresh`.
 */

import { createAdminClient } from "@/services/database/admin";
import { measureUrl, REQUEST_TIMEOUT_MS } from "./onDemand/pageSpeed";
import { isWebUrl, normalizeWebUrl } from "./onDemand/landingPage";
import { TRACKED_PARAMS } from "@/lib/utils/attribution";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";

function lcpOf(reading) {
  return reading?.field?.largest_contentful_paint_ms ?? reading?.lab?.largest_contentful_paint_ms ?? null;
}

/** How old a reading may be before it is refreshed. Served stale meanwhile. */
export const SPEED_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * In-flight measurements by URL, so two callers arriving together make one
 * request. Module-level and therefore per-instance, which is all this needs to
 * be: the durable half is the table, this only stops a stampede inside one process.
 */
const inFlight = new Map();

/** Test seam — the in-flight map is module-level. */
export function clearInFlight() {
  inFlight.clear();
}

function measureOnce(url) {
  if (inFlight.has(url)) return inFlight.get(url);
  const promise = measureBoth(url)
    .then(async (reading) => {
      if (reading) await save(url, reading);
      return reading;
    })
    .catch(() => null)
    .finally(() => inFlight.delete(url));
  inFlight.set(url, promise);
  return promise;
}

/**
 * The canonical key for a page.
 *
 * ⚠️ NORMALISE AT THIS BOUNDARY OR THE FEATURE SILENTLY DOES NOTHING. `products
 * .product_url` is stored bare — "blot.dev", "www.blot.dev" — while the analyzer
 * resolves a full "https://blot.dev/..." off the Meta creative. Without this, the
 * planning prime hands PSI a string that fails the web-URL check and no-ops, so
 * the row is never written and every later surface still pays for a cold pass.
 * Doing it here also means the two spellings share one row instead of measuring
 * the same page twice.
 */
function canonical(url) {
  const u = normalizeWebUrl(url);
  if (!isWebUrl(u)) return null;
  try {
    const parsed = new URL(u);
    // Strip only KNOWN tracking params. A param that changes what the page shows
    // (?variant=red) must survive, or two genuinely different pages collapse onto
    // one row. TRACKED_PARAMS is the same list attribution.js records at signup, so
    // the two halves of "where did this visitor come from" cannot drift apart.
    for (const p of TRACKED_PARAMS) parsed.searchParams.delete(p);
    parsed.hash = "";
    // ⚠️ new URL() APPENDS A ROOT SLASH ("https://blot.dev" → ".../"), which is a
    // different string and therefore a different row for the same page. Drop it for
    // the root path only — a trailing slash deeper in a path can legitimately be a
    // different page, so leave those alone.
    // ⚠️ "www." AND THE BARE HOST ARE ONE PAGE, AND products.product_url HOLDS BOTH
    // SPELLINGS — "blot.dev" on one row, "www.blot.dev" on another. Left alone they
    // become two readings of one site with two verdicts, which is the exact split
    // this key exists to prevent. Confirmed against Google's own resolution: both
    // spellings report the same finalUrl. A redirect between them is real and costs
    // time, so it is REPORTED (see final_url) rather than hidden by this merge.
    parsed.hostname = parsed.hostname.replace(/^www\./i, "");
    return parsed.toString().replace(/\?$/, "").replace(/^(https?:\/\/[^/]+)\/$/, "$1");
  } catch {
    return u;
  }
}

/**
 * The tag we measure the paid path with.
 *
 * ⚠️ A SYNTHETIC PARAM, AND IT IS NOT A FICTION — IT IS VERIFIED. What makes the
 * page slow is HAVING a query string at all, not which one: a CDN keyed on the
 * full URL misses its cached copy and rebuilds from scratch. Measured on blot.dev,
 * the real live ad link came back at 7320ms and this synthetic tag at 7314ms, a
 * 0.08% difference, with a bare fbclid at 7242ms and the untagged page at 4381ms.
 *
 * Using the REAL ad URL instead would key every campaign to its own row (the
 * campaign NAME rides in utm_campaign), so one page would be measured over and
 * over and a rename would invalidate it. One tag, one row, same answer.
 */
const PAID_PROBE = "utm_source=blot_speedcheck";

/**
 * ⚠️ THE PROBE MUST BE UNIQUE EVERY TIME, OR IT MEASURES ITSELF INTO A LIE. A fixed
 * tag is a fixed address, so a CDN keyed on the full URL would cache OUR probe after
 * the first run and every later measurement would come back fast — reporting "no
 * problem" for a site that makes every real visitor wait. A real ad click carries a
 * fresh fbclid and is therefore always a cache miss, so the probe has to be too.
 */
/**
 * ⚠️ Date.now() ALONE COLLIDES, BECAUSE THESE FIRE IN ONE TICK. measureBoth starts five requests
 * together, so several land in the same millisecond and share a probe token — which is precisely the
 * cache-miss guarantee this function exists to provide. It also made the "different probe each time"
 * test flaky: green alone, red under the full suite, where the machine is busy enough to run two
 * calls inside one millisecond. A flaky test in this file is worse than the bug, because it trains
 * you to re-run rather than read.
 *
 * A counter, not randomness: Math.random() would do, but a monotonic suffix is deterministic to
 * reason about and cannot repeat within a process.
 */
let probeSeq = 0;

function paidUrl(key) {
  const probe = `${PAID_PROBE}&_t=${Date.now().toString(36)}${(probeSeq++).toString(36)}`;
  return key.includes("?") ? `${key}&${probe}` : `${key}?${probe}`;
}

/**
 * Both readings for a page: what a direct visitor gets, and what a paid click gets.
 *
 * ⚠️ THE PAID ONE IS THE VERDICT AND THE PAIR IS THE DIAGNOSIS. Every page this
 * product looks at is one somebody pays to reach, so the honest number is the
 * tagged one — checking the bare address is how a slow page passes inspection. But
 * the DIFFERENCE is the actionable part: fine directly and slow from ads means the
 * cache is not handling tracking params, which is a config change rather than a
 * rebuild, and nothing else in the report can tell them that.
 *
 * Two Lighthouse passes, run where the time is free. Quota is 25,000 a day.
 */
/**
 * How many times the verdict path is measured. The median is kept.
 *
 * ⚠️ ONE LIGHTHOUSE RUN IS NOT A TRUSTWORTHY NUMBER, AND I LEARNED THAT THE
 * EXPENSIVE WAY. blot.dev measured 4248, 4254, 4287, 4381 and 4399ms across four
 * consecutive runs, which looked like 3% variance and an argument against
 * repeating. Widen the window and the same URL returns 7185, 7232 and 7334ms — a
 * three-second swing with no change to the page. A single sample lands in one
 * state or the other, so a report could say "poor, 7.3s" one day and "4.2s" the
 * next about an untouched page, and the owner would rightly stop believing it.
 *
 * Three is enough to throw out a lone outlier and cheap enough to be invisible:
 * they run CONCURRENTLY, so wall-clock stays one run, and the quota is 25,000 a
 * day against the handful this uses.
 */
const VERDICT_SAMPLES = 3;

/** The middle value, which discards a single wild run in a way a mean cannot. */
function median(values) {
  const ok = values.filter((v) => v != null).sort((a, b) => a - b);
  return ok.length ? ok[Math.floor(ok.length / 2)] : null;
}

/**
 * The verdict reading: the median of several samples, carrying its own spread.
 *
 * The spread is reported, not hidden — a page that swings three seconds run to run
 * is telling you something real about its hosting, and flattening that to one
 * number throws the signal away.
 */
function medianReading(readings) {
  const usable = readings.filter(Boolean);
  if (!usable.length) return null;
  const lcps = usable.map(lcpOf).filter((v) => v != null);
  const mid = median(lcps);
  // Keep the sample whose LCP IS the median, so every metric on it is internally
  // consistent — a synthesised blend of three runs describes no real page load.
  const chosen = usable.find((r) => lcpOf(r) === mid) || usable[0];
  return {
    ...chosen,
    samples: lcps.length,
    // Present only when the runs genuinely disagreed; the analyst is told to read
    // a wide spread as instability rather than as a precise measurement.
    lcp_spread_ms: lcps.length > 1 ? Math.max(...lcps) - Math.min(...lcps) : null,
  };
}

async function measureBoth(key) {
  // ⚠️ THE DESKTOP RUN IS FREE IN WALL-CLOCK AND IT IS WHY THE PAIR IS WORTH HAVING. These already
  // run concurrently, so a fifth call finishes inside the time the slowest of the other four takes,
  // and the quota is 25,000 a day against the handful this uses.
  //
  // What it buys is a DIAGNOSIS rather than a second number. Mobile slow + desktop fast means the
  // page is heavy for a phone (images, CPU); both slow means the server is slow for everyone. Those
  // are different problems with different fixes, and the mobile figure alone cannot tell them apart.
  // One sample is enough: desktop is a comparison, never the verdict.
  //
  // ⚠️ IT MEASURES THE PAID URL, NOT THE BARE ONE, AND THAT IS NOT INCIDENTAL. The mobile figure it
  // gets compared against is the tag-appended one, which misses the CDN cache on purpose. Measuring
  // desktop bare would compare a cached hit to an uncached miss and report a phone problem on every
  // site with a CDN — inventing the exact diagnosis this pair exists to get right.
  const [direct, desktop, ...samples] = await Promise.all([
    measureUrl(key),
    measureUrl(paidUrl(key), "desktop"),
    ...Array.from({ length: VERDICT_SAMPLES }, () => measureUrl(paidUrl(key))),
  ]);
  const paid = medianReading(samples);
  if (!direct && !paid) return null;
  // Both readings describe the row's page, so they carry the row's URL. The probe
  // token exists to defeat caching, not to be shown to anyone or compared later.
  return {
    url: key,
    direct: direct && { ...direct, url: key },
    paid: paid && { ...paid, url: key },
    // ⚠️ IN THE SAME ROW ON PURPOSE, THOUGH THE TABLE HAS A `strategy` COLUMN THAT COULD HOLD A
    // SECOND. These are only useful as a pair, and separate rows would let a fresh mobile reading
    // sit beside a stale desktop one — a comparison that would quietly lie. The row's `strategy`
    // stays 'mobile' because it names the viewport the VERDICT rests on, which is still mobile.
    desktop: desktop && { ...desktop, url: key },
  };
}

/**
 * The load time for one URL.
 *
 * @param {string} url
 * @param {object} [opts]
 * @param {boolean} [opts.forceFresh]  ignore the stored reading and measure now
 * @param {number}  [opts.wait]        ms to wait on a measurement before giving up
 * @returns {Promise<object|null>} the reading plus its provenance, or null
 */
export async function readSpeed(rawUrl, { forceFresh = false, wait = 0 } = {}) {
  const url = canonical(rawUrl);
  if (!url) return null;
  const row = await load(url);
  const age = row ? Date.now() - Date.parse(row.measured_at) : null;
  /**
   * ⚠️ A ROW CAN BE FRESH AND STILL BE INCOMPLETE, WHICH IS NOT THE SAME THING. Rows written before
   * the desktop pass existed carry no desktop reading at all, and being under the 24-hour TTL they
   * answered every read for a day — so the mobile-versus-hosting diagnosis silently never appeared
   * and looked like a feature that had not shipped. Age is not the only reason to re-measure.
   *
   * ⚠️ THE KEY, NOT THE VALUE. `measureBoth` always writes a `desktop` key, null included, so a
   * present-but-null one means "measured, PSI failed" — re-measuring that on every read would put a
   * page whose desktop pass genuinely fails into a permanent measurement loop. Only a MISSING key
   * means "written by code that never tried".
   */
  const incomplete = !!row?.metrics && !("desktop" in row.metrics);
  const stale = row ? age > SPEED_TTL_MS || incomplete : false;

  // A fresh row answers everything except an explicit re-check.
  if (row && !stale && !forceFresh) return present(row, { refreshing: false });

  const measuring = measureOnce(url);

  // Nothing stored, so there is no honest answer to give yet — wait if the caller
  // can afford to, otherwise let them render without it.
  if (!row) {
    const reading = wait > 0 ? await within(measuring, wait) : null;
    return reading ? present(await load(url), { refreshing: false }) : null;
  }

  // ⚠️ A RE-CHECK WAITS; A ROUTINE READ DOES NOT. Someone who just clicked
  // Reanalyze is explicitly asking whether their fix worked, and a number from
  // before the fix is worse than a slow one. Everyone else gets what we have.
  if (forceFresh && wait > 0) {
    const reading = await within(measuring, wait);
    if (reading) return present(await load(url), { refreshing: false });
  }

  // Stale, or a re-check that ran long: hand back what we have, clearly labelled,
  // with the refresh still running behind it.
  return present(row, { refreshing: true });
}

/**
 * Measure a URL in the background because we have just learned about it.
 *
 * ⚠️ THE ONLY PLACE THE 25 SECONDS IS GENUINELY FREE. The moment a product or a
 * plan names its destination, nobody is waiting on a speed number — so measuring
 * it there means every later surface reads a row instead of a spinner. Fire and
 * forget by contract: it must never delay the turn that triggered it.
 */
export function primeSpeed(rawUrl, { force = false } = {}) {
  const url = canonical(rawUrl);
  if (!url) return;
  try {
    if (force) {
      measureOnce(url).catch(() => {});
      return;
    }
    load(url)
      .then((row) => {
        if (row && Date.now() - Date.parse(row.measured_at) <= SPEED_TTL_MS) return;
        measureOnce(url).catch(() => {});
      })
      .catch(() => {});
  } catch {}
}

/**
 * How long each surface is willing to wait, when there is genuinely nothing to
 * serve and a measurement has to happen.
 *
 * ⚠️ A RE-CHECK IS THE ONE PLACE A LONG WAIT IS THE RIGHT ANSWER. Everywhere else
 * the wait buys a number the owner did not ask for; on Reanalyze it is the number
 * they clicked the button for, and handing them a pre-fix reading instead would
 * tell them their work failed. Cold passes measured up to 34.5s, and the analyzer
 * starts measuring several seconds before it asks, so 40s clears the tail. It is a
 * ceiling, not a cost: a measurement landing at 22s returns at 22s.
 */
export const ROUTINE_WAIT_MS = 20000;
/**
 * Chat waits a little, but not a lot. Someone who asked Blot to look at their page
 * is present and typing, so a stored reading (the usual case) returns instantly and
 * a never-measured URL gets a short grace rather than a 35-second silence. Missing
 * it costs one line in one answer, and the measurement it started means the next
 * ask has it.
 */
export const CHAT_WAIT_MS = 10000;
export const RECHECK_WAIT_MS = 40000;

/**
 * Wait for the measurement to actually finish.
 *
 * ⚠️ A 20-SECOND WAIT MEANT THE FIRST REPORT ON ANY NEW PAGE HAD NO SPEED SECTION — which is the
 * report a new user sees. Cold Lighthouse passes measured 17.6 through 34.5 seconds, so a 20s
 * ceiling loses the majority of them. Live on nomohaus.com the whole speed section was simply
 * absent, with nothing on screen saying why, and the audit stored that null permanently.
 *
 * ⚠️ IT IS NOT AN UNBOUNDED WAIT — it is the point at which the REQUESTS THEMSELVES give up. The
 * five PSI calls run concurrently under AbortSignal.timeout(REQUEST_TIMEOUT_MS), so nothing can
 * still be running after that; a few seconds of slack covers the median and the round trip. Past
 * this there is genuinely nothing left to wait for.
 *
 * Only for the surface where someone clicked Analyze and is watching a progress list. Everywhere
 * else the wait buys a number nobody asked for, which is what ROUTINE_WAIT_MS is still for.
 */
export const FULL_WAIT_MS = REQUEST_TIMEOUT_MS + 5000;

/** The stored reading, shaped for a caller, with how old it is stated. */
function present(row, { refreshing }) {
  if (!row) return null;
  const ageMs = Date.now() - Date.parse(row.measured_at);
  return {
    ...row.metrics,
    measured_at: row.measured_at,
    age_hours: Math.round((ageMs / 3600000) * 10) / 10,
    // ⚠️ NEVER PRESENT A STORED READING AS LIVE. A silently stale number is the
    // failure this whole module exists to avoid; a visibly stale one is honest.
    stale: ageMs > SPEED_TTL_MS,
    refreshing,
    // The last MATERIALLY different reading, which is what makes "was 7.2s, now
    // 2.1s" possible. Null until the page actually changes.
    previous: row.previous_metrics || null,
    previous_measured_at: row.previous_measured_at || null,
  };
}

/** Resolve `p` if it lands inside `ms`, else null. `p` keeps running either way. */
function within(p, ms) {
  return Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]);
}

async function load(url) {
  try {
    const { data } = await createAdminClient()
      .from("page_speed_readings")
      .select("url, metrics, previous_metrics, previous_measured_at, measured_at")
      .eq("url", url)
      .eq("strategy", "mobile")
      .maybeSingle();
    return data || null;
  } catch (err) {
    dogfoodLog(`[BLOT DOGFOOD] pagespeed cache read failed for ${url}: ${err.message}`);
    return null;
  }
}

/**
 * The largest contentful paint a verdict actually rests on — the real-visitor
 * number when the page has enough traffic to have one, else the simulated run.
 */
/**
 * The number a verdict rests on: what a PAID click experiences, since that is who
 * every page here is bought for. Falls back to the direct reading when the paid
 * pass failed, so a half-failure still says something true.
 */
function primaryLcp(metrics) {
  return lcpOf(metrics?.paid) ?? lcpOf(metrics?.direct) ?? null;
}

/**
 * Did the page actually change, or is this the same page measured again?
 *
 * ⚠️ WITHOUT THIS, `previous` DECAYS INTO NOISE. Re-measuring several times a day
 * would keep overwriting it with an hour-old reading of the same page, so by the
 * time someone fixed something the "before" would be their own unchanged page and
 * the delta would read as zero. Holding the last materially different reading is
 * what keeps "was 7.2s, now 2.1s" true a week later.
 *
 * 20% because Lighthouse is a simulation and jitters by a few percent between
 * identical runs; a fifth is well outside that and well inside a real fix.
 */
function materiallyDifferent(next, prev) {
  const a = primaryLcp(next);
  const b = primaryLcp(prev);
  if (a == null || b == null) return a !== b;
  if (b === 0) return a !== 0;
  return Math.abs(a - b) / b >= 0.2;
}

async function save(url, reading) {
  try {
    const admin = createAdminClient();
    const existing = await load(url);
    const now = new Date().toISOString();
    // Keep the previous reading only while it still describes a different page.
    const shift = existing && materiallyDifferent(reading, existing.metrics);
    const row = {
      url,
      strategy: "mobile",
      metrics: reading,
      measured_at: now,
      previous_metrics: shift ? existing.metrics : existing?.previous_metrics || null,
      previous_measured_at: shift ? existing.measured_at : existing?.previous_measured_at || null,
    };
    const { error } = await admin.from("page_speed_readings").upsert(row, { onConflict: "url,strategy" });
    if (error) dogfoodLog(`[BLOT DOGFOOD] pagespeed cache write failed for ${url}: ${error.message}`);
    else if (shift) {
      dogfoodLog(`[BLOT DOGFOOD] pagespeed: ${url} CHANGED — ${primaryLcp(existing.metrics)}ms → ${primaryLcp(reading)}ms`);
    }
  } catch (err) {
    dogfoodLog(`[BLOT DOGFOOD] pagespeed cache write threw for ${url}: ${err.message}`);
  }
}
