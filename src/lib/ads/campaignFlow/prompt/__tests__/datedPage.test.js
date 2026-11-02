import { describe, it, expect } from "vitest";
import { datedPage } from "../renderResearchBlock";

// Dogfood 2026-11-01: an earlier read's speed went out as today's fact. Its date rides in its own words.
describe("an earlier page read", () => {
  it("says its date inside the speed and the findings", () => {
    const page = datedPage({ checked_on: "Oct 29, 2026", speed: "very slow: 4.4s to show the main content on a phone", findings: [{ issue: "Facebook scripts block rendering" }] });
    expect(page.speed).toMatch(/4\.4s.*from a check on Oct 29, 2026/);
    expect(page.findings).toMatchObject({ checked_on: "Oct 29, 2026" });
  });
  it("leaves a read with no date as it is", () => {
    expect(datedPage({ speed: "fast" })).toEqual({ speed: "fast" });
  });
});
