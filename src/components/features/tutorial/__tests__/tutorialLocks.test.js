import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const read = (f) => readFileSync(join(process.cwd(), "src", f), "utf8");

/**
 * ⚠️ SOURCE-TEXT ASSERTIONS, BECAUSE THIS SUITE HAS NO DOM. What is guarded here
 * is a rule that spans several unrelated files: while the welcome tutorial holds
 * the composer shut, nothing anywhere may hand the owner a shortcut past the
 * step being taught, or pretend to send something into a chat that cannot
 * receive it. Nothing throws when one of these breaks — the product just quietly
 * lies to somebody on their first ten minutes with it.
 *
 * ⚠️ EVERY DOOR IS LISTED, NOT JUST THE ONE THAT BROKE LAST. The campaigns
 * shortcut was removed from MetaConnectedModal and left in PixelSelectorModal,
 * which is the same modal reached by the other half of the same Meta connect
 * flow — a test naming only the file that was fixed would have passed all the way
 * through the bug.
 */

describe("the campaigns shortcut during the welcome tutorial", () => {
  /**
   * Both modals confirm a finished Meta connection, and the tutorial's very next
   * step teaches the owner to reach Campaigns themselves from the rail or the row
   * in chat. A button that jumps them there skips the step it exists to teach.
   */
  const DOORS = [
    "components/features/settings/IntegrationsSection/MetaConnectedModal/MetaConnectedModal.jsx",
    "components/features/settings/IntegrationsSection/PixelSelectorModal.jsx",
  ];

  for (const file of DOORS) {
    const name = file.split("/").pop();

    it(`${name} asks the tutorial before offering it`, () => {
      const src = read(file);
      expect(src, "must read the tutorial's own signal").toContain("useTutorial");
      // The `active` flag is what locks the composer (PersistentChatPanel's
      // `composerLocked`), so reading anything else here lets the two drift.
      expect(src).toMatch(/active:\s*tutorialActive/);
    });

    it(`${name} withholds the shortcut while the tutorial runs`, () => {
      const src = read(file);
      // Either branch on it in the markup, or refuse to pass the callback down.
      // Both are honest; what matters is that `tutorialActive` gates the jump.
      expect(src).toMatch(/tutorialActive\s*\?/);
    });

    /**
     * ⚠️ THE MODAL ITSELF STAYS. Confirming the connection worked is the whole
     * reason it appears, and Done has to remain a way out or the owner is stuck
     * looking at a dialog with nothing to press.
     */
    it(`${name} still offers Done`, () => {
      expect(read(file)).toContain("Done");
    });
  }
});

/**
 * ⚠️ THE FIRST LANDING HAS TO BE ONE SCREEN, NOT THREE. The chat column, the rail
 * and the rail's own lock overlay each decided independently whether the
 * walkthrough was running, so an owner arriving out of signup got the full nav
 * and an unlocked composer for a moment, then watched both collapse. Whatever
 * else changes, these three must move together.
 */
describe("the workspace while the walkthrough is being set up", () => {
  it("holds the chat column", () => {
    const src = read("components/features/platform/PersistentChatPanel/PersistentChatPanel.jsx");
    expect(src).toContain("holdForTutorial");
    expect(src).toContain("TutorialLoading");
    // Ahead of both real views, or it is not a hold.
    //
    // ⚠️ MEASURED AGAINST THE VIEWS THEMSELVES, NOT AGAINST HOW THEIR CONDITION
    // IS SPELLED. This used to look for the literal `!o.hasActiveConversation`,
    // which broke the moment that test grew a second clause and moved into a
    // named `showIdle` — a rename failing a lock test teaches people to edit the
    // test. Both components are what the hold has to come before.
    const hold = src.indexOf("{holdForTutorial ? (");
    const idle = src.indexOf("<IdleView");
    const active = src.indexOf("<ChatView");
    expect(hold).toBeGreaterThan(-1);
    expect(idle).toBeGreaterThan(-1);
    expect(active).toBeGreaterThan(-1);
    expect(hold).toBeLessThan(idle);
    expect(hold).toBeLessThan(active);
  });

  it("holds the rail shut at the same time", () => {
    const src = read("components/features/platform/AppRail/AppRail.jsx");
    expect(src).toMatch(/tutorialSettling \|\| !isUnlocked\(feature\)/);
    // Every row goes through the one predicate, or some of the nav stays live.
    expect(src, "no row may read isUnlocked directly").not.toMatch(/locked=\{!isUnlocked\(/);
    expect(src).not.toMatch(/const locked = !isUnlocked\(/);
  });

  it("explains the shut rail rather than just dimming it", () => {
    expect(read("components/features/tutorial/TutorialRailLock.jsx"))
      .toMatch(/\(active \|\| settling\)/);
  });

  /**
   * ⚠️ THE HOLD MUST BE ABLE TO GIVE UP. One of its clauses waits on a WRITE (the
   * tutorial conversation being created), and a write can keep failing — without a
   * ceiling that is a spinner with no way past it, which is worse than the flash
   * this replaced.
   */
  it("cannot hold forever", () => {
    const src = read("contexts/TutorialContext.jsx");
    expect(src).toContain("HOLD_CEILING_MS");
    expect(src).toMatch(/settling = wantsHold && !holdExpired/);
  });
});

describe("actions the walkthrough is not ready for", () => {
  /**
   * ⚠️ THE WALKTHROUGH OPENS EVERY ONE OF THESE PANELS AND ASKS THE OWNER TO LOOK
   * AROUND, WHICH IS EXACTLY WHY THEY NEED GUARDING. Two minutes in, standing in
   * front of Generate, New campaign and Analyze, with a chat that cannot answer a
   * question about any of them. Each of these spends real money or starts real
   * work; none of them is a step.
   */
  /**
   * ⚠️ CreativeStudioTab's Generate IS GATED TOO, AND IS DELIBERATELY NOT LISTED
   * HERE. That panel is a separate feature still in progress, so it is not on
   * master yet — naming its path would make this suite fail on a checkout that
   * simply does not have the file. Add the row when the Studio lands.
   */
  const GATED = [
    ["components/features/platform/panels/CampaignsPanel/CampaignsPanel.jsx", "building a campaign"],
    ["components/features/platform/panels/LandingPanel/LandingPanel.jsx", "re-analyzing the page"],
    ["components/features/platform/panels/AdTemplatesTab/AdTemplatesTab.jsx", "copying a template"],
  ];

  for (const [file, what] of GATED) {
    const name = file.split("/").pop();

    it(`refuses ${what} (${name})`, () => {
      const src = read(file);
      expect(src, "must ask the shared gate").toContain("useTutorialGate");
      expect(src, "must actually refuse, not just read the flag").toMatch(/gate\.block\(/);
      expect(src, "must say so").toContain("TutorialGateToast");
    });
  }

  /**
   * ⚠️ THE AD LIBRARY IS THE EXCEPTION AND MUST STAY ONE. It already owns a Toast
   * for its save confirmations, so it reads `locked` and routes the message
   * through that — a second `fixed top-6` notice would stack on the first.
   */
  it("does not stack a second toast on the Ad Library", () => {
    const src = read("components/features/platform/panels/ResearchPanel/AdLibraryTab.jsx");
    expect(src).toContain("useTutorialGate");
    expect(src).toMatch(/locked: copyLocked/);
    expect(src).not.toContain("TutorialGateToast");
    expect(src).toMatch(/setToast\(COPY_LOCKED_NOTICE\)/);
  });

  /**
   * ⚠️ THE CHECK COMES BEFORE THE FLIGHT, NOT AFTER. Both ad walls start the
   * fly-to-composer animation BEFORE the attach (deliberately — a missing rect
   * still copies), so a gate below it would let the ad sail down to the composer
   * and then quietly do nothing. That is the confusing half of the bug with none
   * of the useful half.
   */
  it("checks before starting the fly-to-chat animation", () => {
    for (const file of [
      "components/features/platform/panels/AdTemplatesTab/AdTemplatesTab.jsx",
      "components/features/platform/panels/ResearchPanel/AdLibraryTab.jsx",
    ]) {
      const src = read(file);
      const guard = Math.max(src.indexOf("gate.block(COPY_LOCKED_NOTICE)"), src.indexOf("if (copyLocked)"));
      // `setFlight({` is the flight ITSELF — a bare `setFlight(` would match
      // clearFlight's reset further up the file.
      const flight = src.indexOf("setFlight({");
      expect(guard, `${file}: the guard must exist`).toBeGreaterThan(-1);
      expect(flight, `${file}: the flight must exist`).toBeGreaterThan(-1);
      expect(guard).toBeLessThan(flight);
    }
  });

  /**
   * ⚠️ THE THREE PANELS THE TUTORIAL ACTUALLY NEEDS STAY LIVE. Setting a margin,
   * connecting Meta and reading the brand kit ARE steps — gating any of them
   * would make the walkthrough impossible to finish, which is a far worse bug
   * than an ungated button.
   */
  it("leaves the panels the walkthrough depends on alone", () => {
    for (const file of [
      "components/features/platform/panels/ProductsPanel.jsx",
      "components/features/platform/panels/IntegrationsPanel.jsx",
      "components/features/platform/panels/BrandKitPanel.jsx",
    ]) {
      expect(read(file), `${file} must not be gated`).not.toContain("useTutorialGate");
    }
  });

  /** Both notices name when the thing comes back, rather than only refusing. */
  it("promises the action back instead of just saying no", () => {
    const src = read("components/features/tutorial/useTutorialGate.js");
    for (const key of ["TUTORIAL_ACTION_NOTICE", "COPY_LOCKED_NOTICE"]) {
      const notice = src.match(new RegExp(`${key}\\s*=\\s*\\n?\\s*"([^"]+)"`))?.[1] || "";
      expect(notice, `${key} must exist`).not.toBe("");
      expect(notice, `${key} must name the tutorial`).toMatch(/tutorial/i);
      // No em dashes or semicolons in UI copy.
      expect(notice).not.toMatch(/[\u2014;]/);
    }
  });

  /**
   * ⚠️ THE GATE READS THE SAME FLAG THAT LOCKS THE COMPOSER. PersistentChatPanel
   * sets `composerLocked = tutorialActive`, so any other source here would
   * eventually refuse an action while the chat sat open, or the reverse.
   */
  it("reads the same signal that locks the composer", () => {
    expect(read("components/features/tutorial/useTutorialGate.js"))
      .toMatch(/const \{ active \} = useTutorial\(\)/);
    expect(read("components/features/platform/PersistentChatPanel/PersistentChatPanel.jsx"))
      .toMatch(/composerLocked = tutorialActive/);
  });
});
