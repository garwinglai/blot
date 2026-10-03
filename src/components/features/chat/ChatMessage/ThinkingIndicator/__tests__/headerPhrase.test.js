/**
 * What the indicator's header says while a turn runs.
 *
 * ⚠️ IT IS WHAT THE TURN IS DOING, NOT WHAT IT IS DOING RIGHT NOW. It used to be whatever
 * label arrived last. Live 2026-09-21, a three-minute ads turn: the header read "Checking
 * the ads hold up..." — a two-second validation that happened to run last — while
 * "Writing your angles, hooks and copy..." had scrolled into the collapsed list below it.
 * The owner reads the header to know what they are waiting for, so it has to name the wait.
 */
import { describe, it, expect } from "vitest";
import { headerPhrase, rowLabel, REASONING_ROW, FIRST_STEP } from "../headerPhrase";

const WRITING = "Writing your angles, hooks and copy, and drawing up the pictures, normally two to three minutes...";

describe("the header holds the turn's own work", () => {
  it("keeps the turn's headline however the steps move under it", () => {
    for (const step of ["Reading your message...", "Reworking what the check caught...", "Checking the ads hold up...", null]) {
      expect(headerPhrase({ headline: WRITING, step, cycling: true, heardFromServer: true }), String(step)).toBe(WRITING);
    }
  });

  // The filler exists to make a blank wait bearable. Behind a headline the wait is not
  // blank, and a second voice saying the same thing less well is noise.
  it("outranks the cycling filler and the pipeline default", () => {
    expect(headerPhrase({ headline: WRITING, cycledPhrase: "Pondering the universe..." })).toBe(WRITING);
    expect(headerPhrase({ headline: WRITING, hasPipeline: true, step: null })).toBe(WRITING);
  });
});

describe("without one, nothing changes", () => {
  it("still shows the live step", () => {
    expect(headerPhrase({ step: "Generating image..." })).toBe("Generating image...");
  });

  // The wait for the server's first word is part of reading the turn.
  it("opens on the first step before the server has spoken", () => {
    expect(headerPhrase({ cycling: true, heardFromServer: false })).toBe(FIRST_STEP);
  });

  it("falls back to the filler, then to something rather than nothing", () => {
    expect(headerPhrase({ cycling: true, heardFromServer: true, cycledPhrase: "Pondering the universe..." }))
      .toBe("Pondering the universe...");
    expect(headerPhrase({})).toBe("Pondering...");
  });

  it("names the plan build when a checklist is up with no label yet", () => {
    expect(headerPhrase({ hasPipeline: true })).toBe("Building your plan");
  });
});

describe("the list never repeats the header", () => {
  const GAPS = "Going over what's missing...";

  // Live 2026-10-02: the header and the spinning row both read "Going over what's missing...".
  it("names the reasoning between tools as its own row when it is the headline", () => {
    expect(rowLabel(GAPS, GAPS)).toBe(REASONING_ROW);
  });

  it("leaves every other step as it came", () => {
    expect(rowLabel("Priced a sale at about $163.82", GAPS)).toBe("Priced a sale at about $163.82");
    expect(rowLabel(GAPS, null)).toBe(GAPS);
    expect(rowLabel(null, GAPS)).toBe(null);
  });
});
