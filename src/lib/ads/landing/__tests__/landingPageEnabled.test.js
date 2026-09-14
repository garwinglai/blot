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
  // Off unless somebody opts in, same rule as the competitor switch — a
  // flag that defaults to ON ships the thing it was written to stop.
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

// Five ways in. The welcome tutorial locks the product until every step is
// done, so an ungated `landing` step would strand every new account behind
// an instruction to click a row that isn't there.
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

  // The tool and the prompt gate together — a tool removed from under a
  // prompt still describing it means the model calls something not there.
  it("removes the chat tool and its instructions in one move", () => {
    const tools = read("lib/ai/agents/blot/simple/buildSimpleTools.js");
    expect(tools).toMatch(/LANDING_PAGE_ENABLED \? \{ open_page_analysis:/);
    const prompt = read("lib/ai/agents/blot/simple/buildSimplePrompt.js");
    expect(prompt).toMatch(/\$\{LANDING_PAGE_ENABLED \?/);
  });

  // inspect_website stays ungated: it answers in the reply with no panel or
  // report, so "review my homepage" still works.
  it("leaves inspect_website alone", () => {
    const src = read("lib/ai/agents/blot/simple/buildSimpleTools.js");
    expect(src).toMatch(/inspect_website: createInspectWebsiteTool\(ctx\),/);
  });
});

describe("what /start does with it off", () => {
  it("draws no landing page row in the checklist", () => {
    expect(ANALYSIS_STEPS.map((s) => s.step)).not.toContain("page");
  });

  // A lead captured while the feature was on still carries `audit`; its row
  // must not reappear on refresh with no track to render it under.
  it("rebuilds no landing page row even for a lead that has an audit", () => {
    const steps = progressFromLead({
      stage: "done",
      brand: { analysis: {} },
      audit: { status: "ok", speed: { field: {} } },
    });
    expect(steps.map((s) => s.step)).not.toContain("page");
  });

  // Pins that the measurement itself is skipped, not just its row: its only
  // consumers are the gated track and tab.
  it("never calls readLeadPageSpeed", () => {
    const src = read("app/api/onboarding/analyze/route.js");
    expect(src).toMatch(/!LANDING_PAGE_ENABLED[\s\S]{0,80}readLeadPageSpeed/);
  });

  // With the feature off nothing writes `audit`, so the short-circuit must
  // accept `!LANDING_PAGE_ENABLED` too, or a reload re-crawls and re-calls
  // the model for every finished lead.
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

  // The rail is the source of truth for these names, not a bulleted list
  // inside the tutorial copy.
  it("keeps Landing page out of the rail entirely", () => {
    expect(RAIL_ROW_LABELS).not.toContain("Landing page");
  });

  // A heading names a promise about a row that must exist in the rail. The
  // general rule (a heading naming a panel must match the rail verbatim, with
  // one carve-out) lives in tutorialSteps.test.js — this only checks it for
  // the hidden landing feature.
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

// The campaign build and the analyst still read pages — that's part of
// judging a campaign, not a destination of its own, so it stays ungated.
describe("the reads inside a campaign are untouched", () => {
  const FLAG = /LANDING_PAGE_ENABLED/;

  for (const file of [
    "services/analysis/onDemand/pageAuditStore.js",
    "components/features/ads/AdCampaign/CampaignDetailPage/ReportTab/ReportLandingPage.jsx",
  ]) {
    it(file, () => expect(read(file)).not.toMatch(FLAG));
  }
});
