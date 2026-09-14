import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const read = (rel) => readFileSync(join(process.cwd(), "src", rel), "utf8");

/**
 * The ring on the Creatives tabs. See TutorialTabGlow.
 *
 * No step is currently called "creatives", so the ring never paints, but it
 * costs nothing to keep and still points somewhere real if that step returns.
 */
describe("pointing at the tab to click next", () => {
  it("only paints during the creatives step", () => {
    const src = read("components/features/tutorial/TutorialTabGlow.jsx");
    expect(src).toMatch(/stepId !== "creatives"/);
  });

  it("is still handed to the tab bar", () => {
    expect(read("components/features/platform/panels/PlanTabs.jsx")).toContain("tab.overlay");
    expect(read("components/features/platform/panels/CreativesTabs.jsx"))
      .toMatch(/<TutorialTabGlow tab=\{tab\.id\} \/>/);
  });
});

/**
 * The pause between sections, and the demo that replaced a dead end.
 */
describe("the walkthrough's two new doors", () => {
  /**
   * The demo replaces a refusal, it does not bypass one: the composer really
   * is locked at this point, so the template still must not attach.
   */
  it("shows the demo instead of attaching while the tutorial runs", () => {
    const src = read("components/features/platform/panels/AdTemplatesTab/AdTemplatesTab.jsx");
    expect(src).toMatch(/if \(gate\.locked\) \{\s*setDemoOpen\(true\);\s*return;/);
    // And the real attach still happens for everyone else.
    expect(src).toContain("setAdToCopy(templateRefPayload(template));");
  });

  /**
   * The debrief renders on the work, the next step on the release: gating
   * the block's own copy on the continue click would hide the text the
   * pause was added to give people time to read.
   */
  it("renders a step's own copy off the work, not off the release", () => {
    const src = read("components/features/tutorial/TutorialStepBlock.jsx");
    // The call, not the word: both function names appear in this file's own
    // comments, so a bare identifier match would false-positive on prose.
    expect(src).toMatch(/isStepWorkDone\(/);
    expect(src).not.toMatch(/[^k]isStepDone\(/);
  });
});
