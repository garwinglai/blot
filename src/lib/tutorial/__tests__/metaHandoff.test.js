import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { heldForMetaModal, TUTORIAL_STEP_IDS } from "../tutorialSteps";
import { TUTORIAL_TASKS } from "../tutorialScript";

const read = (rel) => readFileSync(join(process.cwd(), "src", rel), "utf8");

/**
 * ⚠️ THE BUG THIS EXISTS FOR: connect Meta, work through the ad account picker
 * and the pixel dialog, press Done, and find the next question already asked and
 * answered. `metaConnected` flips when a spendable ad account lands, which is
 * several clicks before the owner is looking at the chat again — so "what do you
 * want to try first?" and its three buttons arrived, animated and finished under
 * a dimmed backdrop. Owner's report 2026-09-10.
 */
describe("holding the walkthrough while Meta's own dialogs are up", () => {
  const walked = ["site_scan", "brand", "products", "meta", "choose"];

  it("stops at Meta while a dialog is open", () => {
    expect(heldForMetaModal(walked, true)).toEqual([
      "site_scan", "brand", "products", "meta",
    ]);
  });

  it("carries on the moment the dialog closes", () => {
    expect(heldForMetaModal(walked, false)).toEqual(walked);
  });

  /**
   * ⚠️ IT IS A PAUSE, NOT A DISMISSAL. The condition is "a dialog is on screen
   * right now", so a reload mid-flow releases the tour rather than stranding it
   * behind a dialog that no longer exists. Nothing records that one was shown.
   */
  it("never persists the hold", () => {
    const ctx = read("contexts/TutorialContext.jsx");
    expect(ctx).toMatch(/const \[metaModals, setMetaModals\] = useState\(0\)/);
    // Session state only: it must not reach the writer or the done keys.
    expect(ctx).not.toMatch(/write\(\{ *metaModal/);
    expect(read("lib/tutorial/tutorialSteps.js")).not.toMatch(/"meta_modal"/);
  });

  /**
   * ⚠️ A COUNT, NOT A BOOLEAN. Two dialogs hand over inside one flow — ad account,
   * then pixel — and with a plain flag the first one unmounting reports "closed"
   * while the second is opening, which reopens the gap this closes.
   */
  it("survives one dialog handing over to the next", () => {
    expect(read("contexts/TutorialContext.jsx"))
      .toMatch(/setMetaModals\(\(n\) => Math\.max\(0, n \+ \(open \? 1 : -1\)\)\)/);
  });

  /** Steps before Meta are untouched, and an account that skipped it is too. */
  it("holds nothing when Meta is not in the transcript yet", () => {
    expect(heldForMetaModal(["site_scan", "brand"], true)).toEqual(["site_scan", "brand"]);
  });

  /** The hold only matters because `choose` is what comes next. */
  it("is holding back the three-way question specifically", () => {
    expect(TUTORIAL_STEP_IDS.indexOf("choose"))
      .toBe(TUTORIAL_STEP_IDS.indexOf("meta") + 1);
  });
});

/**
 * Every dialog in the connect flow reports itself, not just the last one.
 *
 * ⚠️ THE HOLD STARTS AT THE AD ACCOUNT PICKER. Choosing an account is what makes
 * `metaConnected` true, so a hold that began at the pixel dialog would already
 * have let the walkthrough speak.
 */
describe("the dialogs that report themselves", () => {
  const doors = [
    "components/features/settings/IntegrationsSection/AdAccountSelectorModal.jsx",
    "components/features/settings/IntegrationsSection/PixelSelectorModal.jsx",
    "components/features/settings/IntegrationsSection/MetaConnectedModal/MetaConnectedModal.jsx",
  ];

  it.each(doors)("%s holds the walkthrough while it is open", (file) => {
    const src = read(file);
    expect(src).toContain("useMetaModalHold");
    expect(src).toMatch(/useMetaModalHold\(/);
  });

  /**
   * ⚠️ THE HOOK IS CALLED UNCONDITIONALLY AND TAKES THE FLAG. All three of these
   * return null early — on `isOpen`, on a missing integration, on an empty account
   * list — so a hook called after that exit would break the rules of hooks on the
   * render where the dialog closes.
   */
  it("reports through a flag rather than a conditional call", () => {
    const hook = read("components/features/tutorial/useMetaModalHold.js");
    expect(hook).toMatch(/export function useMetaModalHold\(open\)/);
    expect(hook).toMatch(/if \(!open\) return undefined;/);
    // Unmounting releases it, which is what makes a reload safe.
    expect(hook).toMatch(/return \(\) => reportMetaModal\(false\);/);
  });

  it("is read by the transcript, not just recorded", () => {
    const src = read("components/features/tutorial/TutorialTranscript.jsx");
    expect(src).toMatch(/heldForMetaModal\(all, metaModalOpen\)/);
  });
});

/**
 * The copyable prompt that now closes each "Try this" box.
 *
 * ⚠️ IT REPLACED A SENTENCE ABOUT BLOT. The boxes ended on "I use your product
 * image to generate ads", which is a fact rather than something to do — so the
 * one box whose whole job is getting somebody to type something closed on a
 * paragraph. Owner's call 2026-09-10.
 */
describe("the prompt you can take to the composer", () => {
  it("gives every choice a prompt to copy", () => {
    for (const task of TUTORIAL_TASKS) {
      expect(task.prompt, task.id).toBeTruthy();
    }
  });

  /**
   * ⚠️ THE "@" IS IN THE COPIED STRING FOR THE TWO THAT NEED IT. Tagging is what
   * makes the answer about their catalogue, and a prompt pasted without it asks
   * about a noun. Analysis is about a campaign, so a tag there would open the
   * product picker over a question with nothing to do with products.
   */
  it("carries the tag on the two that are about a product", () => {
    for (const id of ["copy_ad", "draft_campaign"]) {
      expect(TUTORIAL_TASKS.find((t) => t.id === id).prompt, id).toContain("@");
    }
    expect(TUTORIAL_TASKS.find((t) => t.id === "analyze_campaign").prompt).not.toContain("@");
  });

  /** No box may still end on the line this replaced. */
  it("no longer closes on what Blot does with the product", () => {
    for (const task of TUTORIAL_TASKS) {
      const lines = task.guidance?.tryThis || [];
      expect(lines.join(" "), task.id).not.toMatch(/^.*I use your product/i);
    }
  });

  /**
   * ⚠️ IT COPIES, IT DOES NOT SEND. Every one of these starts a turn that costs
   * credits and, in the campaign case, produces a plan. Pressing a suggestion is
   * not consent to spend.
   */
  it("copies rather than sending or filling the composer", () => {
    const src = read("components/features/tutorial/TutorialCopyPrompt.jsx");
    expect(src).toMatch(/navigator\.clipboard\.writeText\(text\)/);
    expect(src).not.toMatch(/onSend|setInput|submit/i);
  });

  /**
   * ⚠️ A REFUSED CLIPBOARD IS NOT AN ERROR WORTH SHOWING. An insecure origin or a
   * browser that asks first leaves the prompt on screen to select by hand, so a
   * message would be noise about a convenience rather than about the task.
   */
  it("says nothing when the clipboard refuses", () => {
    expect(read("components/features/tutorial/TutorialCopyPrompt.jsx"))
      .toMatch(/\} catch \{\n(\s*\/\/.*\n)+\s*\}/);
  });
});

/**
 * ⚠️ THE BOX IS SUNK INTO THE PAGE, NOT RAISED OFF IT. Every other container in
 * the transcript is a card on the surface, and one more of those reads as a
 * fourth thing to click. Owner's call 2026-09-10.
 */
describe("the shape of the Try this box", () => {
  const src = () => read("components/features/tutorial/TutorialTryThis.jsx");

  it("is a well, using the ramp's own sunken step", () => {
    expect(src()).toMatch(/bg-sand/);
    expect(src()).toMatch(/shadow-\[inset_0_2px_/);
  });

  /**
   * ⚠️ DARK MODE NEEDS ITS OWN DEPTH. An inset shadow at light-mode strength is
   * nearly invisible on a dark ground, which would leave the hole reading as a
   * flat panel on exactly the theme that ships as the default.
   */
  it("keeps the hole readable in dark mode", () => {
    expect(src()).toMatch(/dark:shadow-\[inset_0_2px_/);
  });

  /** The copy button sits back up at `paper`, one step out of the hole. */
  it("puts the copy button above the floor of the well", () => {
    expect(read("components/features/tutorial/TutorialCopyPrompt.jsx")).toMatch(/bg-paper/);
  });
});

/**
 * ⚠️ THE TIMES ARE WHAT THE OWNER IS COMPARING, so they belong on the row with
 * the thing they are the cost of. Stacked underneath, three ways to get a
 * campaign became a nine-line block out of three short facts. Owner's call
 * 2026-09-10.
 */
describe("the ranked list's timings", () => {
  it("sets the time on the title's own row", () => {
    const src = read("components/features/tutorial/TutorialRankedList.jsx");
    expect(src).toMatch(/flex items-baseline justify-between/);
    expect(src).toMatch(/\{item\.formula\}/);
    // Not a paragraph of its own under the title any more.
    expect(src).not.toMatch(/<p className="mt-0\.5 font-mono[^"]*">\{item\.formula\}/);
  });

  it("still has real times to show", () => {
    const ranked = TUTORIAL_TASKS.find((t) => t.id === "draft_campaign").guidance.ranked;
    expect(ranked.every((r) => r.formula)).toBe(true);
  });
});
