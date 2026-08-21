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
