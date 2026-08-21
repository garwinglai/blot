import { describe, it, expect } from "vitest";
import {
  NOT_A_CONVERSION,
  eventsNeedingMapping,
  mappingState,
  unmappedEvents,
  standardEventVolumes,
  splitCandidates,
  hasNoConversionEvent,
  isLegalTarget,
  pixelMappingGate,
  findStoredMap,
} from "../pixelEventMap";

/**
 * The live dogfood pixel (1111146234549821), read from Meta on 2026-08-21.
 * Every custom event here fires on a BUTTON CLICK. The account only exists once
 * OAuth finishes, so none of them is a signup — the database had zero new rows
 * while these counted 50. This fixture is the bug that started the work.
 */
const LIVE = [
  { name: "PageView", count: 5680, standard: true },
  { name: "Lead | Try Free", count: 30, standard: false },
  { name: "Lead | Free Analaysis", count: 12, standard: false },
  { name: "See Details | Challenge", count: 3, standard: false },
  { name: "View More Challenge", count: 3, standard: false },
  { name: "Lead | Start Challenge", count: 2, standard: false },
];

const PIXEL = "px_live";
const stored = (entries, extra = {}) => ({ pixel_id: PIXEL, entries, ...extra });

describe("which events the owner is asked about", () => {
  it("asks about custom events, biggest first", () => {
    expect(eventsNeedingMapping(LIVE).map((e) => e.name)).toEqual([
      "Lead | Try Free", "Lead | Free Analaysis", "See Details | Challenge",
      "View More Challenge", "Lead | Start Challenge",
    ]);
  });

  it("never asks about Meta's own names", () => {
    // A correctly configured pixel is not taxed with a question it answers itself.
    const names = eventsNeedingMapping([
      { name: "Purchase", count: 40, standard: true },
      { name: "CompleteRegistration", count: 12, standard: true },
    ]);
    expect(names).toEqual([]);
  });

  it("ignores names that have never fired", () => {
    expect(eventsNeedingMapping([{ name: "Whatever", count: 0, standard: false }])).toEqual([]);
  });
});

describe("resolution state", () => {
  it("is resolved with no question to ask", () => {
    expect(mappingState(null, PIXEL, [{ name: "Purchase", count: 9, standard: true }])).toBe("resolved");
  });

  it("is unresolved until every custom event is answered", () => {
    expect(mappingState(null, PIXEL, LIVE)).toBe("unresolved");
    expect(mappingState(stored({ "Lead | Try Free": NOT_A_CONVERSION }), PIXEL, LIVE)).toBe("unresolved");
  });

  it("is resolved once all are answered, even if every answer is 'not a conversion'", () => {
    // The correct answer for this pixel. All-clicks is a complete answer.
    const entries = Object.fromEntries(LIVE.filter((e) => !e.standard).map((e) => [e.name, NOT_A_CONVERSION]));
    expect(mappingState(stored(entries), PIXEL, LIVE)).toBe("resolved");
  });

  it("honours an explicit ignore, so the card stops reappearing", () => {
    expect(mappingState(stored({}, { ignored_at: "2026-08-21T00:00:00Z" }), PIXEL, LIVE)).toBe("ignored");
  });

  /** ⚠️ Answers describe ONE pixel. Switching pixels invalidates all of them. */
  it("throws away answers given for a different pixel", () => {
    const entries = Object.fromEntries(LIVE.filter((e) => !e.standard).map((e) => [e.name, NOT_A_CONVERSION]));
    expect(mappingState({ pixel_id: "px_other", entries }, PIXEL, LIVE)).toBe("unresolved");
  });

  it("reopens on only the unanswered events", () => {
    const left = unmappedEvents(stored({ "Lead | Try Free": NOT_A_CONVERSION }), PIXEL, LIVE);
    expect(left.map((e) => e.name)).not.toContain("Lead | Try Free");
    expect(left).toHaveLength(4);
  });
});

describe("volumes strategy actually runs on", () => {
  it("counts a standard event toward itself with no mapping needed", () => {
    const v = standardEventVolumes([{ name: "Purchase", count: 40, standard: true }], null, PIXEL);
    expect(v).toEqual({ PURCHASE: 40 });
  });

  it("counts a custom event toward whatever the owner said it means", () => {
    const v = standardEventVolumes(LIVE, stored({ "Lead | Try Free": "COMPLETE_REGISTRATION" }), PIXEL);
    expect(v).toEqual({ COMPLETE_REGISTRATION: 30 });
  });

  /**
   * ⚠️ THE CASE THE WHOLE FEATURE EXISTS FOR. Every event is a click, so the
   * pixel records no completed conversion. The honest volume is nothing — not
   * 30, not 47 — because guessing one of these into a bucket is what reported
   * button clicks as signups.
   */
  it("reports NOTHING when every event is a click", () => {
    const entries = Object.fromEntries(LIVE.filter((e) => !e.standard).map((e) => [e.name, NOT_A_CONVERSION]));
    expect(standardEventVolumes(LIVE, stored(entries), PIXEL)).toEqual({});
    expect(hasNoConversionEvent(LIVE, stored(entries), PIXEL)).toBe(true);
  });

  it("counts an unanswered event toward nothing, rather than guessing", () => {
    expect(standardEventVolumes(LIVE, null, PIXEL)).toEqual({});
  });
});

describe("split signal", () => {
  it("sums many-to-one and names what Meta can actually see", () => {
    const splits = splitCandidates(LIVE, stored({
      "Lead | Try Free": "COMPLETE_REGISTRATION",
      "Lead | Free Analaysis": "COMPLETE_REGISTRATION",
      "Lead | Start Challenge": "COMPLETE_REGISTRATION",
    }), PIXEL);
    expect(splits).toHaveLength(1);
    // 44 happen on the site; Meta only ever learns from the largest, 30.
    expect(splits[0]).toMatchObject({ target: "COMPLETE_REGISTRATION", total: 44, largest: 30 });
  });

  it("says nothing when one event owns its target", () => {
    expect(splitCandidates(LIVE, stored({ "Lead | Try Free": "COMPLETE_REGISTRATION" }), PIXEL)).toEqual([]);
  });
});

describe("legal answers", () => {
  it("accepts a real target or the explicit no", () => {
    expect(isLegalTarget("PURCHASE")).toBe(true);
    expect(isLegalTarget("COMPLETE_REGISTRATION")).toBe(true);
    expect(isLegalTarget(NOT_A_CONVERSION)).toBe(true);
  });

  it("rejects anything else, so a typo cannot become a target", () => {
    expect(isLegalTarget("SIGNUP")).toBe(false);
    expect(isLegalTarget("")).toBe(false);
    expect(isLegalTarget(undefined)).toBe(false);
  });
});

/**
 * ⚠️ THE STORED ANSWERS AND THE CACHED COUNTS ARE TWO SPELLINGS OF ONE EVENT.
 * The card saves the pixel's RAW name ("Lead | Try Free"). getPixelEventBreakdown
 * strips to alphanumerics, so the strategist's cached volumes arrive as
 * "LEADTRYFREE". A direct lookup missed every time and returned {} — which reads
 * as "this pixel has no conversions", indistinguishable from the owner having
 * said exactly that. It briefly produced the RIGHT answer on the dogfood pixel
 * for the WRONG reason, which is how it nearly shipped.
 */
describe("answers match however the event name is spelled", () => {
  const CANONICAL = [{ name: "LEADTRYFREE", count: 30, standard: false }];
  const RAW_ANSWER = stored({ "Lead | Try Free": "COMPLETE_REGISTRATION" });

  it("finds a raw-name answer from a canonical count", () => {
    expect(standardEventVolumes(CANONICAL, RAW_ANSWER, PIXEL)).toEqual({ COMPLETE_REGISTRATION: 30 });
  });

  it("resolves state across the two spellings", () => {
    expect(mappingState(RAW_ANSWER, PIXEL, CANONICAL)).toBe("resolved");
  });

  it("does not re-ask an event already answered under its raw name", () => {
    expect(unmappedEvents(RAW_ANSWER, PIXEL, CANONICAL)).toEqual([]);
  });

  it("still reports no conversions when the answers really are all clicks", () => {
    const clicks = stored({ "Lead | Try Free": NOT_A_CONVERSION });
    expect(hasNoConversionEvent(CANONICAL, clicks, PIXEL)).toBe(true);
  });
});

/**
 * The gate forces a DECISION, not a mapping. Skip passes; only never-answered
 * blocks. Everything unknown fails open, because blocking on our own missing
 * information punishes the owner for a gap that is ours.
 */
describe("the build gate", () => {
  const CACHED = { LEADTRYFREE: 30, PAGEVIEW: 900 };
  const gate = (over = {}) => pixelMappingGate({
    objective: "OUTCOME_LEADS",
    metadata: { pixel_id: PIXEL, pixel_event_volumes_28d: CACHED, ...over },
  });

  it("blocks a Leads build while events are unanswered", () => {
    expect(gate()?.code).toBe("pixel_events_unmapped");
  });

  it("passes once answered", () => {
    expect(gate({ pixel_event_map: stored({ "Lead | Try Free": NOT_A_CONVERSION }) })).toBe(null);
  });

  /** The escape hatch that makes this a gate and not a hard block. */
  it("passes on an explicit skip", () => {
    expect(gate({ pixel_event_map: stored({}, { ignored_at: "2026-08-21T00:00:00Z" }) })).toBe(null);
  });

  it("never blocks upper funnel, which promotes no pixel event", () => {
    for (const objective of ["OUTCOME_TRAFFIC", "OUTCOME_AWARENESS", "OUTCOME_ENGAGEMENT"]) {
      expect(pixelMappingGate({ objective, metadata: { pixel_id: PIXEL, pixel_event_volumes_28d: CACHED } })).toBe(null);
    }
  });

  it("fails open with no pixel, and with a pixel we have never measured", () => {
    expect(pixelMappingGate({ objective: "OUTCOME_SALES", metadata: {} })).toBe(null);
    expect(pixelMappingGate({ objective: "OUTCOME_SALES", metadata: { pixel_id: PIXEL } })).toBe(null);
    expect(gate({ pixel_event_volumes_28d: {} })).toBe(null);
  });

  it("tells the user both ways out", () => {
    expect(gate().message).toMatch(/Skip mapping/);
  });
});

/**
 * ⚠️ THE OWNER'S ANSWERS SAVED PERFECTLY AND CAME BACK AS UNANSWERED — TWICE.
 *
 * A re-grant leaves a SECOND integration row for the same ad account carrying the
 * same pixel. Every rule for choosing "the" row is arbitrary, so the writer picked
 * one and a later read picked the other, with nothing logged either time. The map
 * names the pixel it describes inside its own payload, so search for that instead
 * of choosing a row.
 */
describe("finding the answers when there are duplicate integration rows", () => {
  const withMap = (pixel_id, entries, updated_at) => ({ metadata: { pixel_event_map: { pixel_id, entries, updated_at } } });

  it("finds the answer on whichever row it was written to", () => {
    const rows = [{ metadata: { pixel_id: PIXEL } }, withMap(PIXEL, { A: NOT_A_CONVERSION }, "2026-08-21T19:38:49Z")];
    expect(findStoredMap(rows, PIXEL).entries).toEqual({ A: NOT_A_CONVERSION });
  });

  it("never returns another pixel's answers", () => {
    expect(findStoredMap([withMap("px_other", { A: "LEAD" }, "2026-08-21T00:00:00Z")], PIXEL)).toBe(null);
  });

  it("prefers the most recent answer when two rows both hold one", () => {
    const rows = [
      withMap(PIXEL, { A: "LEAD" }, "2026-08-01T00:00:00Z"),
      withMap(PIXEL, { A: NOT_A_CONVERSION }, "2026-08-21T19:38:49Z"),
    ];
    expect(findStoredMap(rows, PIXEL).entries).toEqual({ A: NOT_A_CONVERSION });
  });

  it("is null rather than undefined when nothing is stored anywhere", () => {
    expect(findStoredMap([{ metadata: {} }], PIXEL)).toBe(null);
    expect(findStoredMap([], PIXEL)).toBe(null);
    expect(findStoredMap(null, null)).toBe(null);
  });
});
