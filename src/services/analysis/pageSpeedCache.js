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
import { measureUrl } from "./onDemand/pageSpeed";
import { isWebUrl, normalizeWebUrl } from "./onDemand/landingPage";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";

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
  const promise = measureUrl(url)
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
  return isWebUrl(u) ? u : null;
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
  const stale = row ? age > SPEED_TTL_MS : false;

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
function primaryLcp(metrics) {
  return metrics?.field?.largest_contentful_paint_ms ?? metrics?.lab?.largest_contentful_paint_ms ?? null;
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
