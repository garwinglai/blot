import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const leadFlow = readFileSync(
  join(process.cwd(), "src/components/features/onboarding/LeadFlow/LeadFlow.jsx"),
  "utf8",
);

/**
 * Nothing reaches the conversation until the visitor confirms their site.
 *
 * The phase rule lists the stages after confirmation instead of excluding
 * confirm_site, so any other stage falls back to the confirmation card.
 *
 * Structural, because vitest runs `environment: "node"` with no React testing
 * library to drive the phase through a render.
 */
describe("the conversation cannot open before the site is confirmed", () => {
  it("names the stages that come AFTER confirmation rather than excluding one", () => {
    expect(leadFlow).toContain("CONFIRMED_STAGES");
    // `identify` and `confirm_site` both precede the visitor saying yes, so
    // neither may appear in the list that opens the split view.
    const list = leadFlow.match(/CONFIRMED_STAGES = \[([^\]]*)\]/)?.[1] || "";
    expect(list).toContain("analyzing");
    expect(list).toContain("done");
    expect(list).not.toContain("confirm_site");
    expect(list).not.toContain('"identify"');
  });

  it("falls back to the confirmation card, never to the conversation", () => {
    // An unrecognised stage costs a click. Opening a paid analysis of a site
    // nobody confirmed costs money and trust.
    expect(leadFlow).toContain('CONFIRMED_STAGES.includes(stage) ? "working" : "confirm"');
  });

  it("does not re-identify a resumed lead that already knows the site", () => {
    // The resume lookup is bounded to the same email AND website, so the stored
    // identity is about the site just typed. Re-reading it would rewind the stage.
    expect(leadFlow).toContain("created.resumed && created.lead?.identity");
  });
});
