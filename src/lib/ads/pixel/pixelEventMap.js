/**
 * What each of a pixel's events actually MEANS, as told to us by the owner.
 *
 * ⚠️ BLOT CANNOT READ THIS OFF THE NAMES, AND TRYING IS THE ORIGINAL BUG.
 *
 * A pixel firing "Lead | Try Free" 30 times looks like 30 leads. It was 30
 * button clicks that opened a signup form; the account only exists after OAuth
 * finishes, and the database had zero new rows. A campaign built on that
 * reading optimises toward clicks and reports them as signups — which is
 * exactly the "14 leads, no signups" report that started this work.
 *
 * The word "Lead" is right there in the name and the event is not a lead. So
 * nothing here infers meaning from a string, and nothing pre-fills a guess for
 * the owner to rubber-stamp: a confident suggestion IS the decision, because
 * people accept it. The owner is the only one who knows what their buttons do,
 * so they say, and we store what they said.
 *
 * NOT_A_CONVERSION is a first-class answer, not an escape hatch. Without it the
 * card forces every event onto some Meta enum to let the owner continue, which
 * manufactures the exact mistake above. Most custom events on a real pixel are
 * clicks and page views, and saying so is the correct, complete answer.
 */

import { canonicalEvent, isStandardEventName } from "@/lib/ads/plan/optimizationEventLabels";
import { optimizationEventOptions } from "@/lib/ads/plan/resolveOptimization";

/** The owner's answer for an event that is a click or a view, not a conversion. */
export const NOT_A_CONVERSION = "NOT_A_CONVERSION";

/** Every standard event any objective can optimise toward, as our enums. */
const ALL_TARGETS = Object.freeze([
  ...new Set(
    ["SALES", "LEADS", "TRAFFIC", "AWARENESS", "ENGAGEMENT"].flatMap((o) => optimizationEventOptions(o)),
  ),
]);

/** Canonical name → our enum, so "CompleteRegistration" meets COMPLETE_REGISTRATION. */
const TARGET_BY_CANONICAL = Object.freeze(
  Object.fromEntries(ALL_TARGETS.map((t) => [canonicalEvent(t), t])),
);


/**
 * The owner's answers, keyed canonically.
 *
 * ⚠️ THE ANSWERS ARE KEYED BY THE PIXEL'S RAW NAME ("Lead | Try Free") AND SOME
 * CALLERS ONLY HAVE THE CANONICAL ONE ("LEADTRYFREE"). getPixelEventBreakdown
 * strips to alphanumerics, so the cached volumes and the stored map are two
 * spellings of the same event and a direct lookup silently misses every time —
 * returning "no conversions", which is indistinguishable from the owner having
 * said so. Match the way every other event comparison here matches.
 */
function entriesByCanonical(stored, pixelId) {
  if (!stored || stored.pixel_id !== pixelId) return {};
  const out = {};
  for (const [name, target] of Object.entries(stored.entries || {})) out[canonicalEvent(name)] = target;
  return out;
}

/** A mapping answer is legal if it is a real target or the explicit "no" answer. */
export function isLegalTarget(value) {
  return value === NOT_A_CONVERSION || ALL_TARGETS.includes(value);
}

/**
 * The events the owner has to answer for.
 *
 * Standard-named events are self-evident — Meta's own "Purchase" needs no
 * translation — so asking about them is a tax on a correctly configured pixel.
 * Zero-fire events are noise: a name that has never fired tells us nothing and
 * mapping it decides nothing.
 */
export function eventsNeedingMapping(pixelEvents) {
  return (pixelEvents || [])
    .filter((e) => e && e.count > 0 && !e.standard && !TARGET_BY_CANONICAL[canonicalEvent(e.name)])
    .sort((a, b) => b.count - a.count);
}

/**
 * Where this pixel stands: has the owner answered, refused, or neither.
 *
 * ⚠️ "ignored" IS A REAL RESOLUTION. The owner is allowed to decline (no hard
 * blocks), and declining has to be durable — otherwise the card reappears every
 * turn and becomes something to click past rather than something to read.
 *
 * @returns {"resolved"|"ignored"|"unresolved"}
 */
export function mappingState(stored, pixelId, pixelEvents) {
  const needed = eventsNeedingMapping(pixelEvents);
  // Nothing ambiguous — a standard-only pixel is resolved without being asked.
  if (!needed.length) return "resolved";
  if (!stored || stored.pixel_id !== pixelId) return "unresolved";
  if (stored.ignored_at) return "ignored";
  const entries = entriesByCanonical(stored, pixelId);
  return needed.every((e) => isLegalTarget(entries[canonicalEvent(e.name)])) ? "resolved" : "unresolved";
}

/** The events still unanswered, so the card can reopen on just those. */
export function unmappedEvents(stored, pixelId, pixelEvents) {
  const entries = entriesByCanonical(stored, pixelId);
  return eventsNeedingMapping(pixelEvents).filter((e) => !isLegalTarget(entries[canonicalEvent(e.name)]));
}

/**
 * Per-standard-event 28-day volume, which is the number strategy actually runs on.
 *
 * Standard-named events count toward their own enum. Custom ones count toward
 * whatever the owner said they mean. NOT_A_CONVERSION and unanswered events
 * count toward nothing — an unanswered event is unknown, and guessing it into a
 * bucket is the whole failure mode.
 *
 * ⚠️ MANY-TO-ONE SUMS, AND THAT SUM IS HONEST BUT NOT ACHIEVABLE. Three buttons
 * all meaning "signup" really are 44 signups on the site. Meta still optimises
 * on ONE event name, so it will only ever learn from the biggest of them. Read
 * this total for "is the site converting", and splitCandidates() for "what can
 * Meta actually see".
 */
export function standardEventVolumes(pixelEvents, stored, pixelId) {
  const entries = entriesByCanonical(stored, pixelId);
  const out = {};
  for (const e of pixelEvents || []) {
    if (!e || !(e.count > 0)) continue;
    const self = TARGET_BY_CANONICAL[canonicalEvent(e.name)];
    const target = self || entries[canonicalEvent(e.name)];
    if (!target || target === NOT_A_CONVERSION) continue;
    out[target] = (out[target] || 0) + e.count;
  }
  return out;
}

/**
 * Standard events the owner has split across several pixel events.
 *
 * Meta optimises on one name, so a split means it learns from a fraction of
 * real conversions. Surfaced so Blot can say which fraction, in numbers, rather
 * than optimising quietly on the biggest piece.
 *
 * @returns {Array<{ target, names: string[], total, largest }>}
 */
export function splitCandidates(pixelEvents, stored, pixelId) {
  const entries = entriesByCanonical(stored, pixelId);
  const byTarget = {};
  for (const e of pixelEvents || []) {
    if (!e || !(e.count > 0)) continue;
    const target = TARGET_BY_CANONICAL[canonicalEvent(e.name)] || entries[canonicalEvent(e.name)];
    if (!target || target === NOT_A_CONVERSION) continue;
    (byTarget[target] ||= []).push(e);
  }
  return Object.entries(byTarget)
    .filter(([, list]) => list.length > 1)
    .map(([target, list]) => ({
      target,
      names: list.map((e) => e.name),
      total: list.reduce((s, e) => s + e.count, 0),
      largest: Math.max(...list.map((e) => e.count)),
    }));
}

/**
 * True when the pixel records no completed conversion at all.
 *
 * ⚠️ THE MOST IMPORTANT STATE, AND THE ONE NO MAPPING CAN FIX. When every event
 * is a click, there is nothing on the pixel that says a person finished
 * anything. Meta cannot optimise toward an event that never fires, and a
 * campaign built anyway reports clicks as results — numbers in the dashboard,
 * nothing in the database. The answer is not a better mapping, it is firing a
 * real event at the real moment, so Blot has to say that rather than pick the
 * least-bad row.
 */
export function hasNoConversionEvent(pixelEvents, stored, pixelId) {
  return Object.keys(standardEventVolumes(pixelEvents, stored, pixelId)).length === 0;
}

/**
 * The stored answers for a pixel, found across EVERY integration row.
 *
 * ⚠️ DO NOT RESOLVE THE MAP BY PICKING A ROW. An owner can hold several
 * integration rows for one ad account carrying the same pixel (a re-grant makes
 * a second one), and every rule for choosing "the" row is arbitrary — so the
 * writer picked one, a later read picked the other, and answers that saved
 * perfectly came back as unanswered. The map names the pixel it describes inside
 * its own payload, so searching for that is unambiguous and does not care which
 * row it was written to, or how many rows there are.
 *
 * Ties break on the most recently updated answer, which is the one the owner
 * meant.
 */
export function findStoredMap(rows, pixelId) {
  if (!pixelId) return null;
  return (rows || [])
    .map((r) => r?.metadata?.pixel_event_map)
    .filter((m) => m && m.pixel_id === pixelId)
    .sort((a, b) => Date.parse(b.updated_at || 0) - Date.parse(a.updated_at || 0))[0] || null;
}

/** The stored shape, ready to write to user_integrations.metadata. */
export function buildStoredMap({ pixelId, entries, ignored = false, now }) {
  return {
    pixel_id: pixelId,
    entries: entries || {},
    ignored_at: ignored ? now : null,
    updated_at: now,
  };
}

/** Rebuild event records from cached {name: count} volumes, flag included. */
export function eventsFromVolumes(volumes) {
  return Object.entries(volumes || {}).map(([name, count]) => ({
    name, count, standard: isStandardEventName(name),
  }));
}

/**
 * The build-time gate: may a Sales or Leads plan be built for this account yet?
 *
 * ⚠️ THIS IS A GATE, NOT A BLOCK, AND THE DIFFERENCE IS THE SKIP BUTTON. It does
 * not force a mapping — it forces a DECISION, one click either way. What it
 * prevents is skipping by ACCIDENT: scrolling past the card and getting a budget
 * sized on industry averages without ever knowing a question was asked. An
 * explicit "skip mapping" passes, because declining is the owner's call.
 *
 * Fails OPEN on anything unknown — no pixel, no cached events, upper funnel.
 * A gate that blocks on missing information punishes people for our gaps.
 *
 * @returns {null | { code, message }} null when the build may proceed.
 */
export function pixelMappingGate({ objective, metadata }) {
  const blot = String(objective || "").replace("OUTCOME_", "").toUpperCase();
  // Upper funnel promotes no pixel event, so nothing here applies.
  if (blot !== "SALES" && blot !== "LEADS") return null;

  const pixelId = metadata?.pixel_id;
  if (!pixelId) return null;                       // no pixel — a different problem
  const cached = metadata?.pixel_event_volumes_28d;
  if (!cached || !Object.keys(cached).length) return null;   // never measured — unknown, not unmapped

  // Cached volumes are bare {name: count}; recover the standard flag the API
  // response carried, or PageView reads as an unidentified custom event and the
  // gate can never be satisfied.
  const events = eventsFromVolumes(cached);
  if (mappingState(metadata.pixel_event_map, pixelId, events) !== "unresolved") return null;

  const pending = unmappedEvents(metadata.pixel_event_map, pixelId, events).length;
  return {
    code: "pixel_events_unmapped",
    message:
      `Your pixel is firing ${pending} event${pending === 1 ? "" : "s"} I can't identify, and I'd be `
      + `sizing your budget off industry averages instead of your own numbers. Answer the pixel card `
      + `above and I'll build straight after. If you'd rather not, hit "Skip mapping" on it and I'll `
      + `plan without your pixel data.`,
  };
}
