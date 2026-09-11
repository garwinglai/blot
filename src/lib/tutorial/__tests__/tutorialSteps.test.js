/**
 * ⚠️ THE TWO LANDING-PAGE STEPS ONLY EXIST WHEN THE FEATURE IS ON, and it is OFF
 * by default — see landingPageEnabled.js. This file describes the walkthrough at
 * its full length, which is the contract that has to keep working for the day it
 * comes back. The shortened shape is asserted in landingPageEnabled.test.js.
 */
vi.mock("@/lib/ads/landing/landingPageEnabled", () => ({
  LANDING_PAGE_ENABLED: true,
}));

import { describe, it, expect, vi } from "vitest";
import {
  ALWAYS_OPEN,
  FEATURE,
  TUTORIAL_STEPS,
  TUTORIAL_STEP_IDS,
  DONE_KEYS,
  SKIPPABLE_STEP_IDS,
  STEP_CONTINUE,
  currentStepId,
  filledStepCount,
  highlightFeatures,
  isStepDone,
  isTutorialActive,
  revealedStepIds,
  stepKeyForPanel,
  unlockedFeatures,
  transcriptSettled,
  visibleTranscriptIds,
} from "../tutorialSteps";
import { TUTORIAL_SCRIPT, TUTORIAL_TASKS, TUTORIAL_OUTRO } from "../tutorialScript";
/**
 * ⚠️ THE HEADINGS ARE CHECKED AGAINST THE REAL RAIL, not against a list inside
 * the tutorial copy. They used to be validated against a bulleted description of
 * the menu in the `brand` step, which worked until that list was cut as
 * redundant and left the headings checked against an empty array.
 */
import { RAIL_ROW_LABELS } from "@/lib/workspace/railRows";

const started = (over = {}) => ({ started_at: "2026-09-07T00:00:00Z", done: {}, skipped: {}, ...over });
const done = (...keys) => started({ done: Object.fromEntries(keys.map((k) => [k, true])) });

/**
 * What an account that actually did the walkthrough looks like.
 *
 * ⚠️ RECORDED KEYS ARE NOT THE WHOLE STORY, AND THAT IS DELIBERATE. Three steps
 * are answered by account state rather than by a click: `products` needs a
 * product to exist, `product_details` needs margin and type filled in, and `meta`
 * needs a spendable ad account. So "every key in DONE_KEYS is recorded" means
 * finished only alongside this. A test that asserts completion from clicks alone
 * is asserting a state no real account can be in.
 */
const SATISFIED = {
  hasProducts: true, hasProductDetails: true, metaConnected: true,
  /**
   * ⚠️ THE LAST STEP IS ANSWERED BY A PICK, NOT A CLICK. `choose` finishes when
   * one of the three activation tasks has been chosen, which writes to `tasks`
   * rather than to a done key — so "every key in DONE_KEYS is recorded" is not a
   * finished walkthrough on its own.
   */
  anyTaskChosen: true,
};

/** The same evidence, minus the Meta connection: everything done but the last step. */
const SATISFIED_NO_META = { hasProducts: true, hasProductDetails: true, anyTaskChosen: true };

describe("who the tutorial applies to", () => {
  /**
   * ⚠️ THE MOST IMPORTANT TEST IN THIS FILE. `unlockedFeatures` returning null
   * means "no gate at all", and every account that existed before the tutorial
   * shipped has no `tutorial` object, so it arrives here as null/undefined. If
   * this ever returns a Set for those, every existing customer is locked out of
   * their own workspace on their next visit.
   */
  it("gates nothing for an account that was never enrolled", () => {
    expect(unlockedFeatures(null)).toBeNull();
    expect(unlockedFeatures(undefined)).toBeNull();
    expect(isTutorialActive(null)).toBe(false);
    expect(isTutorialActive({})).toBe(false);
  });

  it("gates nothing once it has been completed", () => {
    const finished = started({ completed_at: "2026-09-07T01:00:00Z" });
    expect(unlockedFeatures(finished)).toBeNull();
    expect(isTutorialActive(finished)).toBe(false);
  });

  /**
   * ⚠️ EVERY STEP DONE MEANS NO GATE, EVEN BEFORE completed_at IS WRITTEN. That
   * write is a round trip fired from an effect, and holding the workspace shut
   * for its duration would show a locked rail for a beat after the celebration.
   */
  it("gates nothing once every step is behind them, before the write lands", () => {
    const all = done(...DONE_KEYS);
    expect(currentStepId(all, SATISFIED)).toBeNull();
    expect(unlockedFeatures(all, SATISFIED)).toBeNull();
  });

  it("gates everything on a fresh enrolment, bar the always-open set", () => {
    const set = unlockedFeatures(started());
    expect(set).toBeInstanceOf(Set);
    expect(set.has(FEATURE.BRANDKIT)).toBe(false);
    /**
     * ⚠️ THE RAIL IS OPEN FROM THE FIRST STEP NOW, and that is not a hole. The
     * `rail_hover` step that used to unlock it was cut as a waste of the owner's
     * time, so `site_scan` carries FEATURE.RAIL instead — otherwise the menu
     * never expands and every later "click it in the left menu" points at a bar
     * that will not open. The ROWS are still locked one at a time.
     */
    expect(set.has(FEATURE.RAIL)).toBe(true);
    expect([...set].sort()).toEqual([...ALWAYS_OPEN, FEATURE.RAIL].sort());
  });

  /**
   * ⚠️ SETTINGS IS HOW SOMEBODY PAYS US AND MUST NEVER BE LOCKED. Every trial
   * ends, and the paywall's route to checkout, the Stripe billing portal's
   * return_url and `/settings?error=…` from a failed connect all land on
   * `?panel=settings` — which applyPanel would refuse for the whole walkthrough.
   * Stranding someone between an expired trial and the payment screen is worse
   * than a tutorial nobody finishes.
   */
  it("never locks the panel that leads to payment", () => {
    expect(ALWAYS_OPEN.has(FEATURE.SETTINGS)).toBe(true);
    for (const p of [started(), done("site_scan"), done(...DONE_KEYS.filter((k) => k !== "meta"))]) {
      expect(unlockedFeatures(p).has(FEATURE.SETTINGS)).toBe(true);
    }
  });
});

describe("where the owner is", () => {
  it("opens on the first step", () => {
    expect(currentStepId(started())).toBe("site_scan");
  });

  it("advances one step at a time as evidence lands", () => {
    expect(currentStepId(done("site_scan"))).toBe("page_scan");
    expect(currentStepId(done("site_scan", "page_scan"))).toBe("brand");
  });

  /**
   * ⚠️ A SKIPPED STEP IS PASSED, NOT PENDING. The three skippable steps can be
   * genuinely impossible — no website on file, a refused analysis, a Meta
   * account that will not connect — and a skip that did not advance the pointer
   * would be a button that visibly does nothing.
   */
  it("treats a skipped step as behind them", () => {
    const skipped = started({ skipped: { site_scan: true } });
    expect(currentStepId(skipped)).toBe("page_scan");
  });

  /**
   * The order, since it changed: site_scan, page_scan, rail_hover, products,
   * brand, creatives, landing, meta, campaigns, unlock. Products moved from
   * sixth to third and absorbed the old product_details step.
   */
  /**
   * The order, since it changed again: site_scan, page_scan, brand, products,
   * landing, meta, creatives, campaigns, unlock. The hover step is gone and the
   * profile setup (brand, products, Meta) now runs before anything else.
   */
  const THROUGH_BRAND = ["site_scan", "page_scan", "brand", "brand_continue"];
  const THROUGH_PRODUCTS = [...THROUGH_BRAND, "products"];
  const PRODUCTS_SIGNALS = { hasProducts: true, hasProductDetails: true };

  /**
   * ⚠️ THE FIELDS, NOT A BUTTON, AND THE PRODUCTS STEP OWNS THAT NOW. It used to
   * be a second step (`product_details`) sitting right after this one, which sent
   * the owner back into the panel they had just been debriefed about. Folding it
   * in kept the part worth keeping: the step closes when a product actually
   * carries a margin and a type, never on the panel opening.
   */
  it("closes the products step on the fields, not on opening the panel", () => {
    const upto = done(...THROUGH_PRODUCTS);
    expect(currentStepId(upto, { hasProducts: true })).toBe("products");
    expect(currentStepId(upto, PRODUCTS_SIGNALS)).toBe("landing");
  });

  /**
   * ⚠️ OPENING PRODUCTS IS NOT ENOUGH WHEN THERE ARE NONE. The scrape usually
   * fills the panel first, so the recorded click carries the step. When it finds
   * nothing the walkthrough asks the owner to add one by hand, and ticking on the
   * panel opening would walk them into a campaign with nothing to advertise.
   */
  it("holds the products step until a product actually exists", () => {
    const upto = done(...THROUGH_PRODUCTS);
    expect(currentStepId(upto, { hasProducts: false, hasProductDetails: true })).toBe("products");
    expect(currentStepId(upto, PRODUCTS_SIGNALS)).toBe("landing");
  });

  /**
   * ⚠️ THE PAUSE HOLDS THE WALKTHROUGH, WHICH IS THE WHOLE POINT OF IT. Finishing
   * Brand used to reveal the Creatives block in the same commit as the Brand
   * debrief, so somebody reading their brand kit was doing it under a paragraph
   * about a different panel. A continue key is NOT a step and takes no dot, but
   * `currentStepId` has to respect it or the button is decoration.
   */
  it("stays on a step whose continue button has not been pressed", () => {
    const upto = done("site_scan", "page_scan", "brand");
    expect(currentStepId(upto, PRODUCTS_SIGNALS)).toBe("brand");
    expect(currentStepId(done("site_scan", "page_scan", "brand", "brand_continue"), PRODUCTS_SIGNALS))
      .toBe("products");
  });

  /**
   * ⚠️ A SKIPPED STEP IS NEVER HELD BY ITS OWN PAUSE. A skip means the step was
   * impossible, so waiting for a button under copy that never applied would be a
   * dead end with no way past it.
   */
  it("does not hold a skipped step at its continue button", () => {
    const upto = { ...done("site_scan", "page_scan"), skipped: { brand: true } };
    expect(currentStepId(upto, PRODUCTS_SIGNALS)).toBe("products");
  });

  /**
   * ⚠️ META IS THE ONE STEP THE TUTORIAL DOES NOT OWN THE ANSWER TO. A
   * connection made in Settings, in another tab, or before any of this existed
   * is just as connected, and asking someone to connect an account they already
   * connected is the fastest way to look like the product is not reading its own
   * data.
   */
  it("counts a live Meta connection without any recorded click", () => {
    const upto = done(...DONE_KEYS.filter((k) => k !== "meta"));
    expect(currentStepId(upto, { ...SATISFIED_NO_META, anyTaskChosen: false })).toBe("meta");
    expect(currentStepId(upto, SATISFIED)).toBeNull();
  });
});

describe("what is reachable", () => {
  it("opens a step's own features when that step becomes current, not after", () => {
    // Standing ON the brand step, Brand must already be openable — the step is
    // "go and open it".
    const atBrand = done("site_scan", "page_scan");
    const set = unlockedFeatures(atBrand);
    expect(set.has(FEATURE.BRANDKIT)).toBe(true);
    expect(set.has(FEATURE.PRODUCTS)).toBe(false);
  });

  it("keeps everything unlocked behind them", () => {
    const atMeta = done("site_scan", "page_scan", "brand", "brand_continue", "products", "landing");
    const set = unlockedFeatures(atMeta, { hasProducts: true, hasProductDetails: true });
    for (const f of [FEATURE.RAIL, FEATURE.BRANDKIT, FEATURE.PRODUCTS, FEATURE.INTEGRATIONS]) {
      expect(set.has(f)).toBe(true);
    }
  });

  it("locks New chat and History for the whole walkthrough", () => {
    const atMeta = done(...DONE_KEYS.filter((k) => k !== "meta"));
    expect(atMeta && unlockedFeatures(atMeta, SATISFIED_NO_META).has(FEATURE.NEW_CHAT)).toBe(false);
    expect(unlockedFeatures(started()).has(FEATURE.HISTORY)).toBe(false);
  });
});

describe("what is on screen", () => {
  it("reveals everything finished plus the step in hand", () => {
    expect(revealedStepIds(started())).toEqual(["site_scan"]);
    expect(revealedStepIds(done("site_scan"))).toEqual(["site_scan", "page_scan"]);
  });

  it("reveals the whole script once the tutorial is over", () => {
    expect(revealedStepIds(done(...DONE_KEYS), SATISFIED)).toEqual(TUTORIAL_STEP_IDS);
  });

  /**
   * ⚠️ ONLY THE CURRENT STEP GLOWS. Lighting up everything reachable says the
   * same as lighting up nothing, and the ring is the walkthrough's only "go here
   * next".
   */
  it("highlights only the current step's own features", () => {
    expect([...highlightFeatures(done("site_scan", "page_scan"))]).toEqual([FEATURE.BRANDKIT]);
    expect([...highlightFeatures(done("site_scan", "page_scan", "brand", "brand_continue"))])
      .toEqual([FEATURE.PRODUCTS]);
    // The two background scans have no feature of their own — their button is
    // in the chat, so nothing in the rail should be lit.
    expect(highlightFeatures(started()).size).toBe(0);
    expect(highlightFeatures(done(...DONE_KEYS), SATISFIED).size).toBe(0);
  });

  /** Every id it lights must be reachable, or the glow points at a locked door. */
  it("never highlights something the owner cannot open yet", () => {
    for (const upto of [[], ["site_scan"], ["site_scan", "page_scan", "rail_hover"]]) {
      const p = done(...upto);
      const open = unlockedFeatures(p) || new Set();
      for (const f of highlightFeatures(p)) expect(open.has(f), `${f} reachable`).toBe(true);
    }
  });
});

describe("the write allowlist the route enforces", () => {
  /**
   * ⚠️ THE ROUTE ALLOWLISTS AGAINST THESE EXACT ARRAYS, so a step id that is not
   * derivable from them is a write the server will silently drop and a step the
   * owner can never finish.
   */
  it("derives one done key per single step and one per part", () => {
    expect(DONE_KEYS).toContain("brand");
    /**
     * ⚠️ THE CONTINUE KEYS ARE IN HERE TOO, AND THEY HAVE TO BE. The route
     * refuses any key not on this list, so a pause whose release cannot be
     * written is a walkthrough that stops permanently at Brand. One key per
     * single step, minus the one multi-part step, plus its three parts, plus one
     * per pause.
     */
    for (const id of Object.keys(STEP_CONTINUE)) {
      expect(DONE_KEYS, `${id} pause`).toContain(`${id}_continue`);
      // A pause is not a step and must never take a dot in the progress row.
      expect(TUTORIAL_STEP_IDS, `${id} is not its own step`).not.toContain(`${id}_continue`);
    }
    const pauses = Object.keys(STEP_CONTINUE).length;
    // One key per step, plus one per pause. No step has `parts` any more.
    expect(DONE_KEYS).toHaveLength(TUTORIAL_STEPS.length + pauses);
  });

  it("allows skipping only the steps that can genuinely fail", () => {
    expect(SKIPPABLE_STEP_IDS).toEqual(["site_scan", "page_scan", "meta"]);
  });

  /** A step that unlocks a feature must name one the workspace knows about. */
  it("only unlocks known features", () => {
    const known = new Set(Object.values(FEATURE));
    for (const step of TUTORIAL_STEPS) {
      for (const f of step.unlocks) expect(known.has(f)).toBe(true);
    }
  });

  it("agrees with isStepDone about a skipped step", () => {
    const step = TUTORIAL_STEPS.find((s) => s.id === "meta");
    expect(isStepDone(step, started({ skipped: { meta: true } }))).toBe(true);
    expect(isStepDone(step, started())).toBe(false);
  });
});

describe("which panel finishes which step", () => {
  /**
   * ⚠️ THE RAIL IS THE OTHER DOOR TO EVERY NAVIGATION STEP, and it is the door
   * the walkthrough spends a step teaching. TutorialPanelWatcher reads this map
   * so both the chat row and the rail row tick the same box — a step that only
   * counted the chat row would leave someone following the instruction exactly
   * and watching nothing happen.
   */
  it("maps every navigation step to the panel that finishes it", () => {
    expect(stepKeyForPanel("brandkit")).toBe("brand");
    expect(stepKeyForPanel("products")).toBe("products");
    expect(stepKeyForPanel("landing")).toBe("landing");
    expect(stepKeyForPanel("campaigns")).toBe("campaigns");
    expect(stepKeyForPanel("research")).toBe("creatives_competitors");
    expect(stepKeyForPanel("assets", { tab: "templates" })).toBe("creatives_templates");
  });

  /**
   * ⚠️ THE GUARD FOR THE BUG THAT SHIPPED. `campaigns` was added as a step long
   * after this map was written, so opening the Campaigns panel ticked nothing
   * and the walkthrough stopped dead on its last navigation step — with the
   * stale "campaigns is not a step" assertion below still passing happily.
   *
   * Enumerating the script instead of listing panels by hand means the next step
   * someone adds either has a mapping or fails here. A row that opens a panel and
   * is not finished by that panel opening is a dead end, every time.
   */
  it("finishes every panel-opening row in the script by opening its panel", () => {
    for (const step of Object.values(TUTORIAL_SCRIPT)) {
      const card = step.card;
      const rows = card?.kind === "tasks" ? card.tasks : card?.kind === "task" ? [card] : [];
      for (const row of rows) {
        // A row with no feature marks itself (the rail hover). Nothing to map.
        if (!row.feature) continue;
        // ⚠️ A SIGNAL-DRIVEN ROW MUST NOT BE MAPPED. product_details opens the
        // Products panel but is finished by a product actually carrying a margin
        // and a type — mapping it would tick the step for merely looking, which
        // is the button-that-takes-your-word-for-it this step moved away from.
        if (row.completedBy === "signal") continue;
        // Mirrors the panelData TutorialStepBlock passes for the Creatives tabs.
        const data = row.feature === "assets" ? { tab: row.task.replace("creatives_", "") } : undefined;
        expect(stepKeyForPanel(row.feature, data)).toBe(row.task);
      }
    }
  });

  /**
   * ⚠️ A BARE assets OPEN IS THE "MY CREATIVES" TAB, because CreativesPanel
   * itself falls back to "mine" for anything it does not recognise. Clicking
   * Creatives in the rail passes no tab at all, so a stricter match here would
   * mean the rail could never finish that row.
   */
  it("treats a bare Creatives open as My creatives, matching the panel's own default", () => {
    expect(stepKeyForPanel("assets")).toBe("creatives_mine");
    expect(stepKeyForPanel("assets", {})).toBe("creatives_mine");
    expect(stepKeyForPanel("assets", { tab: "mine" })).toBe("creatives_mine");
  });

  /**
   * ⚠️ `integrations` STAYS UNMAPPED ON PURPOSE. The Meta step is finished by the
   * live `metaConnected` signal, not by the panel opening — see isStepDone.
   * Mapping it would let merely looking at Integrations count as connecting an
   * ad account, which is the one step the rest of the product waits on.
   */
  it("maps panels that are not steps to nothing", () => {
    expect(stepKeyForPanel("settings")).toBeNull();
    expect(stepKeyForPanel("integrations")).toBeNull();
  });

  /** Every key it can produce must be one the route will accept. */
  it("only produces keys the write allowlist accepts", () => {
    /**
     * ⚠️ ONLY THE PANELS A STEP STILL NAMES. `stepKeyForPanel` still maps
     * Campaigns, Creatives and its tabs, because those panels still exist and a
     * stale deep link should resolve rather than throw — but the walkthrough no
     * longer has steps for them, so their keys are correctly absent from the
     * allowlist. Asserting the map and the step list agree on panels the tour
     * does not visit is asserting a step that was deliberately removed.
     */
    for (const panel of ["brandkit", "products", "landing"]) {
      expect(DONE_KEYS, panel).toContain(stepKeyForPanel(panel));
    }
  });
});

describe("the script and the step list agree", () => {
  /**
   * ⚠️ A STEP WITH NO COPY RENDERS NOTHING AND CANNOT BE FINISHED. TutorialStepBlock
   * returns null when the script has no entry, so the transcript would simply stop
   * at that step with no card and no way forward — a dead tutorial that throws no
   * error anywhere. Adding a step id and forgetting the copy is a one-line mistake
   * with no other symptom.
   */
  it("has copy for every step, and no copy for a step that does not exist", () => {
    expect(Object.keys(TUTORIAL_SCRIPT).sort()).toEqual([...TUTORIAL_STEP_IDS].sort());
  });

  it("gives every step at least one line and a card", () => {
    for (const id of TUTORIAL_STEP_IDS) {
      const step = TUTORIAL_SCRIPT[id];
      expect(step.lines?.length, `${id} lines`).toBeGreaterThan(0);
      expect(step.card, `${id} card`).toBeTruthy();
      expect(step.card.kind, `${id} card.kind`).toBeTruthy();
    }
  });

  /**
   * ⚠️ NO TASK TICKS FROM SENDING A MESSAGE. A suggested prompt is a question
   * asked, not work done. Each of the three is finished by evidence the work
   * happened: a reference image in a send (ad_copied), a campaign_plans row
   * existing (first_campaign_created), an analysis having run
   * (campaign_analyzed). A `stampOnSend` flag briefly existed here and checked
   * the analyze box the instant the request went out, before Blot had answered.
   */
  it("never ticks a task merely for sending its suggested prompt", () => {
    expect(TUTORIAL_TASKS.filter((t) => t.stampOnSend)).toEqual([]);
  });

  /**
   * ⚠️ THE PROMPT'S TRAILING "@" IS LOAD-BEARING. parseInput only opens the
   * product picker when nothing follows the trigger, so a stray space or a word
   * after it means the owner lands in a composer with no catalog open and a
   * dangling "@" in their message.
   */
  it("keeps the product trigger last in any prompt that asks for one", () => {
    for (const t of TUTORIAL_TASKS.filter((x) => x.prompt?.includes("@"))) {
      expect(t.prompt.endsWith("@"), `${t.id} prompt ends with @`).toBe(true);
    }
  });

  /**
   * ⚠️ A DEBRIEF ANSWERS THE PANEL THE OWNER JUST OPENED, so it only means
   * anything on a step that opens one. Before this, finishing a step dropped
   * straight into the next step's prose — Blot talking about Creatives while the
   * owner was reading the Brand panel they had just been sent to.
   */
  it("puts a debrief on every step that sends the owner into a panel", () => {
    const withPanel = TUTORIAL_STEP_IDS.filter((id) => TUTORIAL_SCRIPT[id].card?.feature);
    for (const id of withPanel) {
      // The Meta step hands off through the campaigns step's own opening line,
      // which reports what was found on the account it just connected.
      if (id === "meta") continue;
      expect(TUTORIAL_SCRIPT[id].debrief?.length, `${id} debrief`).toBeGreaterThan(0);
    }
  });

  /**
   * The "Next up: Creatives" headings under the section dividers.
   *
   * ⚠️ A HEADING ONLY MEANS ANYTHING WHERE A DEBRIEF JUST ENDED. Two blocks open
   * by finishing the previous step's business rather than starting their own —
   * Brand explains the menu that was just hovered, Campaigns reads back the
   * account that was just connected — and both are debrief-less for that reason.
   * Announcing a section above either would name it and then not start it, so
   * the two rules are the same rule and this keeps them that way.
   */
  it("only announces a section where the step above it debriefs", () => {
    for (const id of TUTORIAL_STEP_IDS) {
      const step = TUTORIAL_SCRIPT[id];
      if (!step.nextUp) continue;
      const debriefs =
        Boolean(step.debrief?.length) || (step.card?.tasks || []).some((t) => t.debrief?.length);
      expect(debriefs, `${id} announces "${step.nextUp}" with no debrief above it`).toBe(true);
    }
  });

  /**
   * ⚠️ THE HEADING IS A PROMISE ABOUT THE NEXT BLOCK, so it has to be followed by
   * one. On the last step it would point at the real conversation.
   */
  it("never announces a section after the final step", () => {
    const last = TUTORIAL_STEP_IDS[TUTORIAL_STEP_IDS.length - 1];
    expect(TUTORIAL_SCRIPT[last].nextUp).toBeUndefined();
  });

  /**
   * ⚠️ THE LABEL IS THE MENU'S OWN ROW NAME, VERBATIM. The heading tells the
   * owner where they are going and they are about to look for that exact word in
   * the rail on the left, so "Landing page" cannot drift to "Landing" here.
   *
   * ⚠️ UNLESS THE NEXT BLOCK IS NOT A PLACE, AND EXACTLY ONE IS NOT. Meta hands
   * to "what do you want to try first?", which is a section of the conversation
   * rather than a panel — so its heading may not be a rail label. That carve-out
   * is the whole bug this rule failed to catch: the heading said "Campaigns"
   * because Meta used to hand into a tour of that panel, which made it a valid
   * rail label and a promise the walkthrough no longer keeps. A heading like that
   * must not merely be allowed through — it must be checked NOT to name a
   * destination, or the next stale value passes for the same reason.
   */
  const NOT_A_PLACE = new Set(["Try it out"]);

  it("names sections the way the menu does", () => {
    for (const id of TUTORIAL_STEP_IDS) {
      const label = TUTORIAL_SCRIPT[id].nextUp;
      if (!label) continue;
      if (NOT_A_PLACE.has(label)) {
        expect(RAIL_ROW_LABELS, `${id} announces "${label}" as if it were a panel`)
          .not.toContain(label);
        continue;
      }
      expect(RAIL_ROW_LABELS, `${id} announces "${label}"`).toContain(label);
    }
  });

  /**
   * ⚠️ THE HEADING AFTER META IS NOT A PANEL AND MUST NOT BECOME ONE AGAIN. It
   * opens the three-way choice, which is the last thing the walkthrough does.
   */
  it("hands from Meta to the choice, not to a panel", () => {
    expect(TUTORIAL_SCRIPT.meta.nextUp).toBe("Try it out");
    expect(TUTORIAL_SCRIPT.meta.nextUp).not.toBe("Campaigns");
  });

  /**
   * ⚠️ ROWS OR THE STEP, NEVER BOTH. Clicking the last row finishes the step, so
   * a step carrying both would start that row's debrief and its own in the same
   * commit — the two-things-at-once problem the queue exists to stop, except
   * inside one block, where the queue cannot reach it.
   */
  it("never gives one step both a row debrief and its own", () => {
    for (const id of TUTORIAL_STEP_IDS) {
      const step = TUTORIAL_SCRIPT[id];
      const rowDebriefs = (step.card?.tasks || []).some((t) => t.debrief?.length);
      expect(rowDebriefs && Boolean(step.debrief), `${id} debriefs twice`).toBe(false);
    }
  });

  /**
   * ⚠️ THE HOUSE PUNCTUATION RULE, ENFORCED RATHER THAN REMEMBERED. CLAUDE.md
   * bans em dashes and semicolons in anything a customer reads, and this file is
   * the largest block of customer prose in the product. Code comments are exempt
   * and full of both, which is exactly why a grep cannot check this and walking
   * the actual exported strings can.
   */
  it("keeps em dashes and semicolons out of everything the owner reads", () => {
    const offenders = [];
    const walk = (node, path) => {
      if (typeof node === "string") {
        if (node.includes("—") || node.includes("–") || node.includes(";")) {
          offenders.push(`${path}: ${node.slice(0, 60)}`);
        }
        return;
      }
      if (node && typeof node === "object") {
        for (const [k, v] of Object.entries(node)) walk(v, `${path}.${k}`);
      }
    };
    walk(TUTORIAL_SCRIPT, "script");
    walk(TUTORIAL_OUTRO, "outro");
    walk(TUTORIAL_TASKS, "tasks");
    expect(offenders).toEqual([]);
  });

  /** Every string the owner reads, with its path, for the two rules below. */
  const everyLine = () => {
    const out = [];
    const walk = (node, path) => {
      if (typeof node === "string") return out.push([path, node]);
      if (node && typeof node === "object") {
        for (const [k, v] of Object.entries(node)) walk(v, `${path}.${k}`);
      }
    };
    walk(TUTORIAL_SCRIPT, "script");
    walk(TUTORIAL_OUTRO, "outro");
    walk(TUTORIAL_TASKS, "tasks");
    // `formula` is a deliberate non-sentence ("reference ad + your photo"), and
    // the campaigns overflow fragment is assembled with a number.
    return out.filter(([p]) => !p.endsWith(".formula") && !p.includes(".found."));
  };

  /**
   * ⚠️ THIRD GRADE READING LEVEL, MEASURED ON SENTENCE LENGTH. Owner's call
   * 2026-09-10, the same rule the /start script now carries. Of the two things
   * that set reading level, sentence length is the one worth guarding here: this
   * reader's own vocabulary includes "pixel" and "margin", so a syllable count
   * would fail on exactly the words that have to stay.
   *
   * ⚠️ THE CAP IS PER SENTENCE, NOT PER LINE. A step may say four short things.
   * What it may not do is say one thing across a chain of clauses, which is the
   * shape the Meta step and the site_scan opener were both rewritten out of.
   */
  const sentencesOf = (line) =>
    line.split(/(?<=[.?!])\s+/).map((s) => s.trim()).filter(Boolean);

  it("says one thing per sentence, in about a dozen words or fewer", () => {
    for (const [path, line] of everyLine()) {
      for (const sentence of sentencesOf(line)) {
        const words = sentence.split(/\s+/).length;
        expect(words, `${path} (${words} words): ${sentence}`).toBeLessThanOrEqual(17);
      }
    }
  });

  /**
   * ⚠️ A COMMA DOING A CONJUNCTION'S JOB IS THE EXACT SHAPE THAT WAS REMOVED.
   * "I need the ad account to see spend and results, and the pixel to know which
   * ads actually produce sales, and it's also how a campaign gets launched" is
   * three reasons wearing one coat, and it is now three bullets.
   */
  it("never stacks more than two commas into one sentence", () => {
    for (const [path, line] of everyLine()) {
      for (const sentence of sentencesOf(line)) {
        const commas = (sentence.match(/,/g) || []).length;
        expect(commas, `${path} (${commas} commas): ${sentence}`).toBeLessThanOrEqual(2);
      }
    }
  });

  /**
   * ⚠️ BLOT SPEAKS AS "I", NEVER ABOUT "BLOT". Owner's call 2026-09-10. Two
   * lines broke it and both were at the emotional peak of the walkthrough: the
   * unlock button said "unlock your agent Blot" and the congratulations said
   * "your agent Blot is unlocked" — me announcing myself by name, in the third
   * person, on my own tour.
   *
   * The one legitimate use is the introduction, where naming myself IS the
   * first person ("Hi, I'm Blot").
   */
  it("never refers to itself in the third person", () => {
    for (const [path, line] of everyLine()) {
      if (/I'm Blot|I am Blot/.test(line)) continue;
      expect(line, `${path}: ${line}`).not.toMatch(/\bBlot\b/);
    }
  });
});

/**
 * The row of dots in the title pill. One per step, filling as the owner goes.
 * See TutorialStepDots.
 */
describe("how much of the step row is filled", () => {
  const ids = ["a", "b", "c", "d"];

  it("fills nothing on the first step", () => {
    expect(filledStepCount("a", ids)).toBe(0);
  });

  it("fills everything behind the step in hand", () => {
    expect(filledStepCount("c", ids)).toBe(2);
  });

  /**
   * ⚠️ THE STATE BETWEEN THE LAST STEP TICKING AND THE GATE COMING OFF. `stepId`
   * is null there, and reading that as zero would empty the entire row at the one
   * moment it should read as complete — under a pill that still says the account
   * is locked.
   */
  it("fills the whole row once every step is behind them", () => {
    expect(filledStepCount(null, ids)).toBe(ids.length);
    expect(filledStepCount(undefined, ids)).toBe(ids.length);
  });

  /**
   * ⚠️ AN UNKNOWN ID CLAIMS NOTHING. `indexOf` returns -1, and a negative count
   * would fill the row from the wrong end. It happens for real: the landing
   * switch removes two ids from the list, so a client holding a stale step id
   * asks this exact question.
   */
  it("claims no progress for a step id the list does not have", () => {
    expect(filledStepCount("landing", ids)).toBe(0);
  });

  /**
   * ⚠️ THE ROW IS AS LONG AS THE STEP LIST, WHICH THE LANDING SWITCH CHANGES.
   * A hard-coded count here would draw dots for steps that are not in the
   * walkthrough, and the last one could never fill.
   */
  it("counts against the live step list by default", () => {
    expect(filledStepCount(TUTORIAL_STEP_IDS[0])).toBe(0);
    expect(filledStepCount(null)).toBe(TUTORIAL_STEP_IDS.length);
  });
});

describe("the script's own shape", () => {

  /**
   * ⚠️ A CARD THAT COLLAPSES NEEDS SOMETHING TO COLLAPSE INTO. The action and
   * connect cards render `doneLabel` once their work is finished, so a missing
   * one is an empty row next to a tick — the state the owner sees the longest,
   * since it persists for the rest of the walkthrough.
   */
  it("gives every collapsing card its finished label", () => {
    for (const id of TUTORIAL_STEP_IDS) {
      const { card } = TUTORIAL_SCRIPT[id];
      if (card.kind !== "action" && card.kind !== "connect") continue;
      expect(card.doneLabel, `${id} card.doneLabel`).toBeTruthy();
    }
  });

  /**
   * Every card that records progress must name a key the route will accept, or
   * the click writes nothing and the step never completes.
   */
  /**
   * ⚠️ A SIGNAL-DRIVEN ROW WRITES NOTHING AND SO NEEDS NO KEY. It ticks off
   * account state rather than off a click, and TutorialTaskRow deliberately never
   * calls markDone for one — a recorded click is not evidence that a margin was
   * filled in. Demanding a key for it would have forced a write the route should
   * refuse. Every OTHER row records a click and would be a dead end without one.
   */
  it("only names done keys the write allowlist accepts", () => {
    for (const id of TUTORIAL_STEP_IDS) {
      const { card } = TUTORIAL_SCRIPT[id];
      // The choice card has no task of its own: picking writes to `tasks`.
      if (!card || card.kind === "choose") continue;
      if (card.task && card.completedBy !== "signal") {
        expect(DONE_KEYS, `${id}`).toContain(card.task);
      }
      for (const t of card.tasks || []) {
        if (t.completedBy === "signal") continue;
        expect(DONE_KEYS, `${id}`).toContain(t.task);
      }
    }
  });

  /**
   * ⚠️ THIS STEP OPENS A PANEL BUT IS NOT FINISHED BY OPENING IT, and losing the
   * marker is a step that silently never completes. It was a Done button, on the
   * reasoning that fields edited across any number of products could not be
   * observed — they can, and taking the owner's word for it ticked just as
   * readily for somebody who never opened the panel. `completedBy: "signal"` is
   * what tells stepKeyForPanel's structural test to skip it AND what puts the
   * row's tick on `hasProductDetails` instead of on a recorded click.
   */
  it("makes the owner look at Products before asking them to fill it in", () => {
    const { card } = TUTORIAL_SCRIPT.products;
    expect(card.kind).toBe("tasks");
    const [view, fill] = card.tasks;
    /**
     * ⚠️ LOOK FIRST, THEN FILL IN. It was one signal-driven row asking somebody to
     * set fields on a panel they had never opened — and on an account whose
     * products already carried those fields the row arrived pre-ticked, so the
     * whole step completed without anyone seeing their own catalogue.
     */
    expect(view.task).toBe("products");
    expect(view.completedBy).toBeUndefined();
    expect(stepKeyForPanel(view.feature)).toBe(view.task);

    // ⚠️ THE SECOND ROW CANNOT BE ANSWERED BY A CLICK. Only a product actually
    // carrying a margin and a type finishes it. See isStepWorkDone.
    expect(fill.completedBy).toBe("signal");
    expect(fill.feature).toBe(FEATURE.PRODUCTS);
  });

  /**
   * ⚠️ AOV IS CONTEXT, NOT THE BID BASIS, AND THE COPY HAS TO SAY SO. Break-even
   * is unit price × margin: a cold Meta buyer does not realise the store basket,
   * and pricing off it hid a losing CPA behind an amber verdict on a real
   * account. Copy that promises AOV drives the budget would be teaching the bug.
   * See project_aov_vs_unit_price.
   */
  it("prices margin off the product, and keeps AOV optional", () => {
    const bullets = TUTORIAL_SCRIPT.products.bullets.join(" ");
    /**
     * ⚠️ MATCHES THE CLAIM, NOT THE VOCABULARY, AND HAS BEEN LOOSENED TWICE FOR
     * EXACTLY THAT REASON. First it was /AOV, optional/, which broke on a comma.
     * Then it pinned the literal words "break-even" and "unit price", which broke
     * when the bullets were rewritten as plain questions — same meaning, none of
     * the same nouns. What must never change is the substance: margin is a share
     * of the PRODUCT's own price, so a cold buyer who does not realise the store
     * basket is still priced correctly.
     */
    expect(bullets).toMatch(/Margin:[^?]*\bproduct('s)? price\b/i);
    expect(bullets).toMatch(/AOV\b[^.]*\boptional\b/i);
    /**
     * ⚠️ THE NEGATIVE HALF IS THE ONE THAT PROTECTS THE ACCOUNT. Pricing off the
     * store basket hid a losing CPA behind an amber verdict on a real one, so
     * copy that hands AOV the budget would be teaching the bug back.
     */
    expect(bullets).not.toMatch(/AOV[^.]*\b(drives?|sets?|decides?)\b[^.]*\b(budget|bid|break-even)\b/i);
  });
});

describe("the transcript queue", () => {
  const ids = ["a", "b", "c"];

  /**
   * ⚠️ THE BUG THIS EXISTS FOR. Finishing a step reveals the next step AND the
   * finished step's debrief in one commit, so both typed at once — Blot talking
   * about the panel the owner had just opened over the top of Blot introducing
   * the next one.
   */
  it("stops at the block that is still typing", () => {
    expect(visibleTranscriptIds(ids, { a: false, b: true })).toEqual(["a", "b"]);
  });

  it("shows everything once nothing is typing", () => {
    expect(visibleTranscriptIds(ids, { a: false, b: false, c: false })).toEqual(ids);
  });

  /**
   * ⚠️ SILENCE IS BUSY, NOT SETTLED. A block that has not reported has not had
   * its layout effect run — treating that as finished would let the block after
   * it paint for a frame and then be pulled.
   */
  it("treats a block that has not reported as still typing", () => {
    expect(visibleTranscriptIds(ids, {})).toEqual(["a"]);
    expect(visibleTranscriptIds(ids, { a: false })).toEqual(["a", "b"]);
  });

  /**
   * ⚠️ SILENCE FROM AN ALREADY-ON-SCREEN STEP IS NOT A STALL. They type nothing,
   * so waiting on a report they will never send would reveal a reloaded
   * transcript one block per frame.
   */
  it("never waits on the silence of steps that were already pasted in", () => {
    expect(visibleTranscriptIds(ids, {}, 2)).toEqual(ids);
    expect(visibleTranscriptIds(ids, { c: false }, 2)).toEqual(ids);
  });

  /**
   * ⚠️ THE BUG THE pastedThrough RULE ITSELF SHIPPED WITH, AND THE REASON THIS
   * CASE EXISTS. The last pasted block is the CURRENT step — the one about to
   * produce a debrief — and skipping it by index ignored the one report that
   * matters. Connecting Meta is a full-page OAuth round trip, so from that point
   * on everything was pasted and every debrief raced the next step.
   */
  it("still waits on a pasted step that starts typing a debrief", () => {
    expect(visibleTranscriptIds(ids, { b: true }, 2)).toEqual(["a", "b"]);
    expect(visibleTranscriptIds(ids, { a: true }, 3)).toEqual(["a"]);
  });

  it("handles an empty transcript", () => {
    expect(visibleTranscriptIds([], {})).toEqual([]);
  });

  /**
   * ⚠️ THE ENDING WAITS FOR THE TRANSCRIPT TO STOP TALKING. The composer becomes
   * the unlock button as soon as the last step is current, which is while that
   * step is still typing, so clicking fast used to put the congratulations under
   * a half-written sentence.
   */
  it("reports settled only when everything is shown and quiet", () => {
    expect(transcriptSettled(ids, { a: false, b: false, c: false })).toBe(true);
    expect(transcriptSettled(ids, { a: false, b: true, c: false })).toBe(false);
    expect(transcriptSettled(ids, {})).toBe(false);
    // A revisit long after the fact: nothing typed, nothing reported, settled.
    expect(transcriptSettled(ids, {}, 3)).toBe(true);
  });
});

describe("the ending", () => {
  /**
   * ⚠️ THE META SKIP STAYS ALLOWLISTED EVEN THOUGH THE CARD HIDES IT. The button
   * only appears after a connect actually fails, but the route has to keep
   * accepting the write, or the one person whose account will not connect is
   * trapped in a tutorial with no way past it.
   */
  it("still allows skipping Meta on failure", () => {
    expect(SKIPPABLE_STEP_IDS).toContain("meta");
    expect(SKIPPABLE_STEP_IDS).not.toContain("choose");
  });

  /**
   * ⚠️ CHOOSING IS WHAT ENDS THE WALKTHROUGH. The gate used to come off by
   * clicking the composer on a step whose only job was saying so. The owner came
   * here to make an ad, draft a campaign or read one they are running, so the
   * last step asks which and the pick opens the chat.
   */
  it("ends on the three-way choice", () => {
    expect(TUTORIAL_STEP_IDS[TUTORIAL_STEP_IDS.length - 1]).toBe("choose");
    expect(TUTORIAL_SCRIPT.choose.card.kind).toBe("choose");
  });

  it("is not finished until something has been picked", () => {
    const all = done(...DONE_KEYS);
    expect(currentStepId(all, { ...SATISFIED, anyTaskChosen: false })).toBe("choose");
    expect(currentStepId(all, SATISFIED)).toBeNull();
  });
});
