import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const read = (f) => readFileSync(join(process.cwd(), "src", f), "utf8");

/**
 * Source-text assertions, because this suite has no DOM. What is guarded is
 * a three-file chain with no type linking it: a panel dispatches, a context
 * listens, a row draws. Break any link and nothing errors, the step just
 * keeps sitting there after the owner has already done the work.
 */

const EVENT = "blot:products-saved";

describe("noticing that a product was filled in", () => {
  /**
   * On the drain, not on each save: a row autosaves every edited field, so
   * announcing per-write would fire a burst of revalidations for one piece
   * of typing.
   */
  it("announces from the one place every product write passes through", () => {
    const src = read("components/features/home/HomeAssetsPanel/ProductManagementPanel.jsx");
    expect(src).toContain(EVENT);
    // Inside the drain branch, next to the "saved" flip rather than beside the
    // increment at the top of trackSave.
    const drain = src.indexOf('setSaveStatus("saved")');
    const fire = src.indexOf(EVENT);
    expect(drain).toBeGreaterThan(-1);
    expect(fire).toBeGreaterThan(drain);
  });

  /** The panel must not know about the tutorial: it is a plain products editor every account opens. */
  it("keeps the products panel ignorant of the tutorial", () => {
    const src = read("components/features/home/HomeAssetsPanel/ProductManagementPanel.jsx");
    expect(src).not.toContain("useTutorial");
  });

  it("re-reads progress the moment it hears that", () => {
    const src = read("contexts/TutorialContext.jsx");
    expect(src).toContain(EVENT);
    expect(src).toContain("addEventListener");
    expect(src, "must not leak the listener").toContain("removeEventListener");
  });

  /**
   * The wait has to be visible: refetching at once shortens the delay but
   * does not remove it (autosave debounce plus a PATCH plus this read), and
   * a row that does not move reads as a row that did not count.
   */
  it("says out loud that it is checking", () => {
    const row = read("components/features/tutorial/TutorialTaskRow.jsx");
    expect(row).toContain("busy");
    expect(row).toContain("Checking");
    expect(row, "the spinner replaces the empty checkbox").toMatch(/busy \? \(/);
  });

  /**
   * Not SWR's `isValidating`, which is also true on every routine poll: a
   * row driven by that would blink "Checking" at somebody who touched nothing.
   */
  it("does not drive the row off ordinary polling", () => {
    const src = read("contexts/TutorialContext.jsx");
    expect(src).toContain("recheckingProducts");
    // The prose below the hook explains why, so match the destructure itself
    // rather than the word anywhere in the file.
    const destructure = src.match(/const \{([^}]*)\} = useSWR\("tutorial"/)?.[1] || "";
    expect(destructure, "the SWR destructure must exist").not.toBe("");
    expect(destructure).not.toContain("isValidating");
  });

  /**
   * Only the signal-driven row: every other row ticks off a click it already
   * saw, so a spinner there would be inventing a wait.
   */
  it("shows it only on the row settled by evidence", () => {
    // Built in one shared helper, so the single-row and multi-row branches
    // cannot drift on whether they honour `completedBy`.
    const block = read("components/features/tutorial/TutorialStepBlock.jsx");
    expect(block).toMatch(/busy: row\.completedBy === "signal" && recheckingProducts,/);
    // Both branches go through it, so neither can quietly lose the behaviour.
    expect((block.match(/\{\.\.\.rowProps\(/g) || []).length).toBe(2);
  });
});
