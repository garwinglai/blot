import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const read = (f) => readFileSync(join(process.cwd(), "src", f), "utf8");

/**
 * ⚠️ SOURCE-TEXT ASSERTIONS, BECAUSE THIS SUITE HAS NO DOM. What is guarded is a
 * three-file chain with no type linking it: a panel dispatches, a context
 * listens, a row draws. Break any link and nothing errors — the step simply goes
 * back to sitting there for four seconds after the owner has already done the
 * work, which is the exact complaint this fixed.
 */

const EVENT = "blot:products-saved";

describe("noticing that a product was filled in", () => {
  /**
   * ⚠️ ON THE DRAIN, NOT ON EACH SAVE. A row autosaves every edited field, so
   * announcing per-write would fire a burst of revalidations for one piece of
   * typing. The panel already tracks an in-flight counter for its own
   * "saving/saved" label; that counter reaching zero is the honest moment.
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

  /**
   * ⚠️ THE PANEL MUST NOT KNOW ABOUT THE TUTORIAL. It is a plain products editor
   * that every account opens, tutorial or not. A direct call would make a
   * walkthrough concern a permanent dependency of it.
   */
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
   * ⚠️ THE WAIT HAS TO BE VISIBLE, WHICH WAS THE WORSE HALF OF THE BUG. Refetching
   * at once shortens the delay; it does not remove it (800ms of autosave debounce
   * plus a PATCH plus this read), and a row that does not move still reads as a
   * row that did not count.
   */
  it("says out loud that it is checking", () => {
    const row = read("components/features/tutorial/TutorialTaskRow.jsx");
    expect(row).toContain("busy");
    expect(row).toContain("Checking");
    expect(row, "the spinner replaces the empty checkbox").toMatch(/busy \? \(/);
  });

  /**
   * ⚠️ NOT SWR's `isValidating`, which is also true on every routine poll — a row
   * driven by that would blink "Checking" every four seconds at somebody who had
   * touched nothing.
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
   * ⚠️ ONLY THE SIGNAL-DRIVEN ROW. Every other row ticks off a click it already
   * saw, so it is never waiting on evidence the owner has already produced, and a
   * spinner there would be inventing a wait.
   */
  it("shows it only on the row settled by evidence", () => {
    /**
     * ⚠️ THE PROPS ARE BUILT IN ONE SHARED HELPER NOW, because the single-row and
     * multi-row branches had drifted: only the single one honoured
     * `completedBy`, and the moment Products grew a second row its signal-driven
     * row would have gone back to ticking on a click.
     */
    const block = read("components/features/tutorial/TutorialStepBlock.jsx");
    expect(block).toMatch(/busy: row\.completedBy === "signal" && recheckingProducts,/);
    // Both branches go through it, so neither can quietly lose the behaviour.
    expect((block.match(/\{\.\.\.rowProps\(/g) || []).length).toBe(2);
  });
});
