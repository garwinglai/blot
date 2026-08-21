import { describe, it, expect } from "vitest";
import { conversionCandidates, likelyMatches, STANDARD_EVENTS } from "../pixelStats";

// Verbatim from pixel 1111146234549821 on 2026-08-20 — the pixel whose buttons
// all fire custom names, which is how a campaign came to optimise on a standard
// `Lead` event that had never once fired.
const LIVE = [
  { name: "PageView", count: 5227, standard: true },
  { name: "Lead | Try Free", count: 30, standard: false },
  { name: "Lead | Free Analaysis", count: 12, standard: false },
  { name: "See Details | Challenge", count: 3, standard: false },
  { name: "Lead | Start Challenge", count: 2, standard: false },
  { name: "View More Challenge", count: 1, standard: false },
];

describe("conversionCandidates", () => {
  it("offers every non-traffic event, because the owner knows their own buttons", () => {
    expect(conversionCandidates(LIVE).map((c) => c.name)).toEqual([
      "Lead | Try Free", "Lead | Free Analaysis",
      "See Details | Challenge", "Lead | Start Challenge", "View More Challenge",
    ]);
  });
  it("drops pure traffic events", () => {
    expect(conversionCandidates(LIVE).some((c) => c.name === "PageView")).toBe(false);
  });
});

describe("likelyMatches", () => {
  // ⚠️ COPY ONLY. Claiming "5 events look like a lead" when two are "See Details"
  // and "View More" is the over-claim a bare keyword sweep always invites.
  it("counts only the real look-alikes for the warning sentence", () => {
    expect(likelyMatches(conversionCandidates(LIVE), "lead").map((c) => c.name)).toEqual([
      "Lead | Try Free", "Lead | Free Analaysis", "Lead | Start Challenge",
    ]);
  });
  it("reads a signup or trial as a lead too", () => {
    const events = [{ name: "Signup - trial", count: 4 }, { name: "Newsletter", count: 2 }];
    expect(likelyMatches(events, "lead").map((c) => c.name)).toEqual(["Signup - trial"]);
  });
  it("returns nothing when no name resembles the target", () => {
    expect(likelyMatches([{ name: "View More Challenge", count: 1 }], "purchase")).toEqual([]);
  });
});

describe("STANDARD_EVENTS", () => {
  it("knows Meta's own names from the owner's", () => {
    expect(STANDARD_EVENTS.has("Lead")).toBe(true);
    expect(STANDARD_EVENTS.has("CompleteRegistration")).toBe(true);
    expect(STANDARD_EVENTS.has("Lead | Try Free")).toBe(false);
  });
});
