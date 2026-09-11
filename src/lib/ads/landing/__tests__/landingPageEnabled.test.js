import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import {
  LANDING_PAGE_ENABLED,
  LANDING_PAGE_OFF_MESSAGE,
} from "../landingPageEnabled";
import { TUTORIAL_STEP_IDS, SKIPPABLE_STEP_IDS } from "@/lib/tutorial/tutorialSteps";
import { TUTORIAL_SCRIPT } from "@/lib/tutorial/tutorialScript";
import { progressFromLead } from "@/lib/onboarding/progressFromLead";
import { RAIL_ROW_LABELS } from "@/lib/workspace/railRows";
import { ANALYSIS_STEPS } from "@/components/features/onboarding/LeadPanel/AnalysisChecklist";

const read = (rel) => readFileSync(join(process.cwd(), "src", rel), "utf8");

describe("the landing page kill switch", () => {
  /**
   * ⚠️ OFF UNLESS SOMEBODY OPTS IN, the same rule as the competitor switch.
   * Production hides the feature without an env change; a developer turns it on
   * deliberately. A flag that defaults to ON is a flag that ships the thing it
   * was written to stop.
   */
  it("is off by default", () => {
    expect(LANDING_PAGE_ENABLED).toBe(false);
  });

  it("reads one NEXT_PUBLIC variable, so the client gates agree with the server", () => {
    const src = read("lib/ads/landing/landingPageEnabled.js");
    expect(src).toContain('process.env.NEXT_PUBLIC_LANDING_PAGE_ENABLED === "true"');
  });

  it("has something to say when a standalone read is asked for anyway", () => {
    expect(LANDING_PAGE_OFF_MESSAGE).toMatch(/turned off/i);
  });
});

/**
 * ⚠️ FIVE WAYS IN, AND HIDING THE RAIL ROW ALONE LEAVES THE WORST ONE OPEN. The
 * welcome tutorial LOCKS the product until every step is done, so a `landing`
 * step surviving the removal of the row it tells people to click would strand
 * every new account behind an instruction it cannot follow.
 */
describe("every way in is gated", () => {
  const FLAG = /LANDING_PAGE_ENABLED/;

  const gates = [
    ["the rail row", "components/features/platform/AppRail/AppRail.jsx"],
    ["the pre-signup lead panel tab",
      "components/features/onboarding/LeadPanel/LeadPanel.jsx"],
    ["the analysis checklist track",
      "components/features/onboarding/LeadPanel/AnalysisChecklist.jsx"],
    ["the checklist rebuilt after a reload", "lib/onboarding/progressFromLead.js"],
    ["the pre-signup analyze stream", "app/api/onboarding/analyze/route.js"],
    ["the welcome tutorial's step list", "lib/tutorial/tutorialSteps.js"],
    ["the welcome tutorial's copy", "lib/tutorial/tutorialScript.js"],
    ["the chat tool that opens the panel", "lib/ai/agents/blot/simple/buildSimpleTools.js"],
    ["the prompt block that teaches it", "lib/ai/agents/blot/simple/buildSimplePrompt.js"],
  ];

  for (const [what, file] of gates) {
    it(what, () => expect(read(file)).toMatch(FLAG));
  }

  /**
   * ⚠️ THE TOOL AND THE PROMPT MOVE TOGETHER OR NOT AT ALL. A tool removed from
   * under a prompt still describing it is how a model ends up calling something
   * that is not there, which the owner sees as a turn that does nothing.
   */
  it("removes the chat tool and its instructions in one move", () => {
    const tools = read("lib/ai/agents/blot/simple/buildSimpleTools.js");
    expect(tools).toMatch(/LANDING_PAGE_ENABLED \? \{ open_page_analysis:/);
    const prompt = read("lib/ai/agents/blot/simple/buildSimplePrompt.js");
    expect(prompt).toMatch(/\$\{LANDING_PAGE_ENABLED \?/);
  });

  /**
   * ⚠️ inspect_website IS NOT GATED, DELIBERATELY. It reads a page and answers in
   * the reply, opening no panel and keeping no report, so "review my homepage"
   * still works. Gating it would take a working capability out with the one
   * being hidden.
   */
  it("leaves inspect_website alone", () => {
    const src = read("lib/ai/agents/blot/simple/buildSimpleTools.js");
    expect(src).toMatch(/inspect_website: createInspectWebsiteTool\(ctx\),/);
  });
});

describe("what /start does with it off", () => {
  it("draws no landing page row in the checklist", () => {
    expect(ANALYSIS_STEPS.map((s) => s.step)).not.toContain("page");
  });

  /**
   * ⚠️ A LEAD CAPTURED WHILE THE FEATURE WAS ON STILL CARRIES `audit`, and this
   * is what stops its row reappearing on a refresh — a ticked step under a
   * checklist that has no such track, describing a tab that does not render.
   */
  it("rebuilds no landing page row even for a lead that has an audit", () => {
    const steps = progressFromLead({
      stage: "done",
      brand: { analysis: {} },
      audit: { status: "ok", speed: { field: {} } },
    });
    expect(steps.map((s) => s.step)).not.toContain("page");
  });

  /**
   * ⚠️ THE MEASUREMENT ITSELF, NOT ONLY ITS ROW. Its only consumers are the
   * track and the tab, so running it would be a PageSpeed lookup and two lead
   * writes producing something nobody can open.
   */
  it("never calls readLeadPageSpeed", () => {
    const src = read("app/api/onboarding/analyze/route.js");
    expect(src).toMatch(/!LANDING_PAGE_ENABLED[\s\S]{0,80}readLeadPageSpeed/);
  });

  /**
   * ⚠️ THE REASON THIS TEST EXISTS: with the page half off nothing writes
   * `audit`, so an unconditional `lead.brand && lead.audit` is false on every
   * finished lead — and that branch is the only thing between a reload and a
   * second four-page crawl plus three model calls.
   */
  it("still short-circuits a reload, so a finished lead is not crawled twice", () => {
    const src = read("app/api/onboarding/analyze/route.js");
    expect(src).toContain("if (lead.brand && (!LANDING_PAGE_ENABLED || lead.audit))");
  });
});

describe("what the welcome tutorial does with it off", () => {
  it("drops both landing steps, so no step asks for a row that is gone", () => {
    expect(TUTORIAL_STEP_IDS).not.toContain("landing");
    expect(TUTORIAL_STEP_IDS).not.toContain("page_scan");
  });

  it("still ends on the choice, so the walkthrough can be finished", () => {
    expect(TUTORIAL_STEP_IDS[TUTORIAL_STEP_IDS.length - 1]).toBe("choose");
  });

  it("keeps a skippable step list that names only real steps", () => {
    for (const id of SKIPPABLE_STEP_IDS) expect(TUTORIAL_STEP_IDS).toContain(id);
  });

  /**
   * ⚠️ THE RAIL IS THE SOURCE OF TRUTH FOR THESE NAMES, not a bulleted list
   * inside the tutorial copy. Both checks used to read the `brand` step's menu
   * bullets, which stopped existing when that list was cut as redundant, leaving
   * them asserting things about an empty array. See railRows.js.
   */
  it("keeps Landing page out of the rail entirely", () => {
    expect(RAIL_ROW_LABELS).not.toContain("Landing page");
  });

  /**
   * ⚠️ A HEADING IS A PROMISE ABOUT A ROW THE OWNER IS ABOUT TO GO LOOKING FOR.
   * Naming a place the rail does not have sends them scanning it for something
   * that is not there, on the screen whose job is teaching them where things are.
   *
   * ⚠️ SCOPED TO THE HIDDEN FEATURE, NOT TO EVERY HEADING. The general rule —
   * that a heading naming a panel must match the rail verbatim — lives in
   * tutorialSteps.test.js along with its one carve-out, because the heading after
   * Meta is a section of the conversation rather than a place. Restating the
   * whole rule here meant this file failed for a reason that has nothing to do
   * with the landing page.
   */
  it("announces no section heading for the hidden landing page", () => {
    const headings = TUTORIAL_STEP_IDS.map((id) => TUTORIAL_SCRIPT[id]?.nextUp).filter(Boolean);
    expect(headings).not.toContain("Landing page");
    expect(headings.join(" ")).not.toMatch(/landing/i);
    // And nothing may name a rail row that the kill switch took out of the rail.
    for (const label of headings) {
      expect(RAIL_ROW_LABELS, `"${label}" is a rail row that is hidden`)
        .not.toContain("Landing page");
    }
  });
});

/**
 * ⚠️ THE CAMPAIGN BUILD AND THE ANALYST STILL READ PAGES. A campaign's page read
 * is part of judging that campaign, not a destination of its own — owner's
 * explicit call. Gating these would have taken a working feature out with the
 * one being hidden.
 */
describe("the reads inside a campaign are untouched", () => {
  const FLAG = /LANDING_PAGE_ENABLED/;

  for (const file of [
    "services/analysis/onDemand/pageAuditStore.js",
    "components/features/ads/AdCampaign/CampaignDetailPage/ReportTab/ReportLandingPage.jsx",
  ]) {
    it(file, () => expect(read(file)).not.toMatch(FLAG));
  }
});
