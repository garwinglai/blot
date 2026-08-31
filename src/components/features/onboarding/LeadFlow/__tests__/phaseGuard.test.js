import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const leadFlow = readFileSync(
  join(process.cwd(), "src/components/features/onboarding/LeadFlow/LeadFlow.jsx"),
  "utf8",
);

/**
 * ⚠️ NOTHING REACHES THE CONVERSATION WITHOUT THE VISITOR CONFIRMING THEIR SITE.
 *
 * The bug this guards: the phase rule was "anything that is not confirm_site
 * means we are working". True on a first run, wrong on a resumed one — a
 * returning email resumes a row at stage `done` with an identity already on it,
 * so the split view rendered instantly, and then `identify` rewound the stage
 * and threw the visitor back to the confirmation card. A visible flash, and
 * underneath it a rule that let the chat open on an unconfirmed site.
 *
 * Structural, because the defect is a boolean expression with no wrong output to
 * assert on: both versions render valid screens, one of them at the wrong
 * moment. There is no React testing library in this repo (vitest runs
 * `environment: "node"`, deliberately) to drive the phase through a render.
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
    // identity is about the site just typed. Re-reading it rewound the stage.
    expect(leadFlow).toContain("created.resumed && created.lead?.identity");
  });
});
