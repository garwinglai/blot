import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const read = (rel) => readFileSync(join(process.cwd(), "src", rel), "utf8");

/**
 * The ring on the Creatives tabs. See TutorialTabGlow.
 */
/**
 * ⚠️ THE CREATIVES STEP IS GONE AND THE TAB RING OUTLIVED IT, DELIBERATELY. The
 * walkthrough no longer tours the three Creatives tabs — the last step asks what
 * the owner wants to try instead — but the ring still costs nothing and still
 * points somewhere real if that step ever returns. It renders only while a step
 * called "creatives" is current, which is now never, so an ordinary visit to the
 * panel is untouched.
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
   * ⚠️ THE DEMO REPLACES A REFUSAL, IT DOES NOT BYPASS ONE. The composer really
   * is locked at this point, so the template still must not attach. The check has
   * to come BEFORE the attach and return.
   */
  it("shows the demo instead of attaching while the tutorial runs", () => {
    const src = read("components/features/platform/panels/AdTemplatesTab/AdTemplatesTab.jsx");
    expect(src).toMatch(/if \(gate\.locked\) \{\s*setDemoOpen\(true\);\s*return;/);
    // And the real attach still happens for everyone else.
    expect(src).toContain("setAdToCopy(templateRefPayload(template));");
  });

  /**
   * ⚠️ THE DEBRIEF RENDERS ON THE WORK, THE NEXT STEP ON THE RELEASE. Gating the
   * block's own copy on the continue click would hide the very text the pause was
   * added to give people time to read.
   */
  it("renders a step's own copy off the work, not off the release", () => {
    const src = read("components/features/tutorial/TutorialStepBlock.jsx");
    // ⚠️ THE CALL, NOT THE WORD. Both functions are discussed by name in the
    // comments here, so matching the bare identifier fails on prose that is
    // explaining the very distinction being asserted.
    expect(src).toMatch(/isStepWorkDone\(/);
    expect(src).not.toMatch(/[^k]isStepDone\(/);
  });
});
