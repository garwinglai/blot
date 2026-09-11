import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { TUTORIAL_STEP_IDS, STEP_CONTINUE, DONE_KEYS, FEATURE, TUTORIAL_STEPS } from "../tutorialSteps";
import { TUTORIAL_SCRIPT } from "../tutorialScript";

const read = (rel) => readFileSync(join(process.cwd(), "src", rel), "utf8");

/**
 * The rewritten opening: greet, set up the profile, connect Meta. See the step
 * list for the order and why it changed.
 */
describe("the profile setup runs first", () => {
  it("goes intro, brand, products, Meta", () => {
    const at = (id) => TUTORIAL_STEP_IDS.indexOf(id);
    expect(at("site_scan")).toBe(0);
    expect(at("brand")).toBeLessThan(at("products"));
    expect(at("products")).toBeLessThan(at("meta"));
  });

  /**
   * ⚠️ BRAND FILLS THE WAIT, WHICH IS THE WHOLE REASON IT IS SECOND. The scrape
   * starts on step one and runs about a minute. Putting Products next would have
   * parked a new owner in front of a spinner on the second thing they ever saw,
   * so the copy has to say what is happening in the background.
   */
  it("says why Brand comes while the products load", () => {
    expect(TUTORIAL_SCRIPT.brand.lines.join(" ")).toMatch(/while i grab your products/i);
  });
});

/**
 * ⚠️ THE HOVER STEP IS GONE AND SOMETHING ELSE HAS TO OPEN THE RAIL. It taught a
 * gesture people already know, and cutting it left FEATURE.RAIL with no step to
 * unlock it — which would leave the menu permanently shut while three later steps
 * say "click it in the left menu".
 */
describe("removing the hover step", () => {
  it("has no rail_hover step or copy left", () => {
    expect(TUTORIAL_STEP_IDS).not.toContain("rail_hover");
    expect(TUTORIAL_SCRIPT.rail_hover).toBeUndefined();
    expect(DONE_KEYS).not.toContain("rail_hover");
  });

  it("opens the rail on the very first step instead", () => {
    expect(TUTORIAL_STEPS[0].unlocks).toContain(FEATURE.RAIL);
  });

  /**
   * ⚠️ THE RAIL'S OWN WIRING HAD TO GO WITH IT. AppRail recorded the step on
   * expand and drew a beacon around the whole bar for it, both keyed on a step id
   * that can never be current again. Dead code that reads like a live feature.
   */
  it("leaves nothing in the rail keyed on it", () => {
    expect(read("components/features/platform/AppRail/AppRail.jsx"))
      .not.toMatch(/stepId === "rail_hover"|markDone\("rail_hover"\)/);
  });
});

describe("the greeting", () => {
  /**
   * ⚠️ THE OPENING LINE HAS TO READ BOTH WAYS, WITH A NAME AND WITHOUT ONE.
   * TutorialStepBlock renders "Hi <name>, " + this line, and raises its first
   * letter when there is no name — so the line has to survive both. Email signups
   * never supply a first name, which makes the nameless branch a large minority
   * rather than an edge case.
   *
   * ⚠️ THE SHAPE IS CHECKED, NOT THE WORDS. This used to assert the line started
   * with "welcome to", which pinned one particular sentence rather than the rule
   * — so a copy rewrite to "I'm Blot." failed a test that was not about it, over
   * a line that reads correctly both ways.
   */
  const greetingWith = (name) => {
    const line = TUTORIAL_SCRIPT.site_scan.lines[0];
    return name ? `Hi ${name}, ${line}` : line.charAt(0).toUpperCase() + line.slice(1);
  };

  it("reads as a sentence with a name in front of it", () => {
    const named = greetingWith("Austin");
    // No dangling comma, and something after the name.
    expect(named).toMatch(/^Hi Austin, \S/);
    // ⚠️ NOT "Hi Austin, Welcome" — a capital mid-sentence is the tell that the
    // line was written as a standalone rather than to sit behind a name.
    expect(named).not.toMatch(/^Hi Austin, [A-Z][a-z]/);
  });

  it("reads as a sentence with no name at all", () => {
    expect(greetingWith(null)).toMatch(/^[A-Z]/);
    expect(greetingWith(null)).not.toMatch(/^Hi[ ,]/);
  });

  /**
   * ⚠️ MOST ACCOUNTS HAVE NO FIRST NAME. Email signups never supply one, so the
   * nameless path is a large minority rather than an edge case, and it is the one
   * that cannot be checked by looking at a dogfood account.
   */
  it("falls back through the business name to a capitalised hello", () => {
    const src = read("components/features/tutorial/TutorialStepBlock.jsx");
    expect(src).toContain("signals?.firstName || signals?.businessName");
    expect(src).toMatch(/charAt\(0\)\.toUpperCase\(\)/);
  });

  /**
   * ⚠️ THE SAFETY PROMISE IS IN THE FIRST BLOCK AND HAS TO STAY THERE. Approval
   * before anything spends money is the product's core constraint, and this is
   * the first time a new owner is told about it. See CLAUDE.md.
   */
  it("promises approval before anything runs", () => {
    const opening = TUTORIAL_SCRIPT.site_scan.after.join(" ");
    expect(opening).toMatch(/never execute anything until you approve/i);
  });

  it("numbers the three things rather than bulleting them", () => {
    expect(TUTORIAL_SCRIPT.site_scan.ranked).toHaveLength(3);
    // No formula on these: they are three jobs, not three recipes.
    for (const item of TUTORIAL_SCRIPT.site_scan.ranked) {
      expect(item.title).toBeTruthy();
      expect(item.formula).toBeUndefined();
    }
  });
});

describe("the products wait", () => {
  it("has its own copy for the minute it is still reading", () => {
    expect(TUTORIAL_SCRIPT.products.waiting?.length).toBeGreaterThan(0);
  });

  /**
   * ⚠️ THE WAITING LINE STAYS ONCE SHOWN. Swapping it for the finished copy
   * deletes a sentence the reader has already read, mid-scroll, the instant it
   * stops being true. The transcript is a record of what happened.
   */
  it("keeps the waiting line above the finished copy", () => {
    const src = read("components/features/tutorial/TutorialStepBlock.jsx");
    expect(src).toContain("sawWaitingRef");
    expect(src).toMatch(/lines: \[\.\.\.\(step\.waiting \|\| \[\]\), \.\.\.step\.lines\]/);
  });

  /** The four fields the owner asked for, in the panel's own words. */
  it("asks for price, AOV, margin and type", () => {
    const bullets = TUTORIAL_SCRIPT.products.bullets.join(" ");
    for (const field of ["Price:", "AOV", "Margin:", "Type:"]) {
      expect(bullets, field).toContain(field);
    }
  });
});

describe("connecting Meta", () => {
  /**
   * ⚠️ SKIPPING IS A REAL OUTCOME AND THE COPY HAS TO NAME WHAT IT COSTS. A
   * single "we're connected" debrief would congratulate somebody for a connection
   * they declined. Ads and campaigns still work without it; managing live
   * campaigns does not.
   */
  it("says something different when the owner skipped it", () => {
    const step = TUTORIAL_SCRIPT.meta;
    expect(step.debrief?.length).toBeGreaterThan(0);
    expect(step.skippedDebrief?.length).toBeGreaterThan(0);
    const skipped = step.skippedDebrief.join(" ");
    expect(skipped).toMatch(/still build campaigns and ads/i);
    expect(skipped).toMatch(/integration settings/i);
  });

  it("picks between them on the recorded skip", () => {
    expect(read("components/features/tutorial/TutorialStepBlock.jsx"))
      .toMatch(/stepId === "meta" && progress\?\.skipped\?\.meta/);
  });
});

describe("the pause after Brand", () => {
  /**
   * ⚠️ "Next" RATHER THAN THE DESTINATION, WHICH IS THE ONE EXCEPTION. Every
   * other pause names where it goes, on the reasoning that a bare Next asks
   * somebody to give up what they are reading for nothing. The owner asked for
   * Next here, and the debrief above the button already says what happens.
   */
  it("is a pause on Brand and nowhere else in the first half", () => {
    expect(STEP_CONTINUE.brand).toBe("Next");
    expect(DONE_KEYS).toContain("brand_continue");
    expect(TUTORIAL_STEP_IDS).not.toContain("brand_continue");
  });
});
