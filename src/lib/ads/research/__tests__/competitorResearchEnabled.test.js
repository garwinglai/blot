import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import {
  COMPETITOR_RESEARCH_ENABLED,
  COMPETITOR_RESEARCH_OFF_MESSAGE,
} from "../competitorResearchEnabled";

const read = (rel) => readFileSync(join(process.cwd(), "src", rel), "utf8");

describe("the competitor research kill switch", () => {
  /**
   * ⚠️ OFF UNLESS SOMEBODY OPTS IN. Production hides the feature without an env
   * change; a developer turns it on deliberately. A flag that defaults to ON is
   * a flag that ships the thing it was written to stop.
   */
  it("is off by default", () => {
    expect(COMPETITOR_RESEARCH_ENABLED).toBe(false);
  });

  it("reads one NEXT_PUBLIC variable, so the client gates agree with the server", () => {
    const src = read("lib/ads/research/competitorResearchEnabled.js");
    expect(src).toContain('process.env.NEXT_PUBLIC_COMPETITOR_RESEARCH_ENABLED === "true"');
  });

  it("has something to say when a run is asked for anyway", () => {
    expect(COMPETITOR_RESEARCH_OFF_MESSAGE).toMatch(/turned off/i);
  });
});

/**
 * ⚠️ FIVE WAYS IN, AND HIDING THREE IS A FEATURE THAT STILL SHIPS. Two of the
 * five spend money — the /start analyze stream pays for a search before anyone
 * has signed up, and the panel's POST bills an owner — so a cosmetic fix is
 * worse than none: it hides the evidence and keeps the cost.
 */
describe("every way in is gated", () => {
  const FLAG = /COMPETITOR_RESEARCH_ENABLED/;

  const gates = [
    ["the signed-in panel tab",
      "components/features/platform/panels/ResearchPanel/ResearchPanel.jsx"],
    ["the pre-signup lead panel tab",
      "components/features/onboarding/LeadPanel/LeadPanel.jsx"],
    ["the analysis checklist row",
      "components/features/onboarding/LeadPanel/AnalysisChecklist.jsx"],
    ["the checklist rebuilt after a reload", "lib/onboarding/progressFromLead.js"],
    ["the pre-signup analyze stream", "app/api/onboarding/analyze/route.js"],
    ["the signed-in run POST", "app/api/research/runs/route.js"],
    ["the claim that copies a lead's research", "services/onboarding/claimLead.js"],
  ];

  for (const [what, file] of gates) {
    it(what, () => expect(read(file)).toMatch(FLAG));
  }

  it("does not mount the research tab's hooks when off", () => {
    const src = read("components/features/platform/panels/ResearchPanel/ResearchPanel.jsx");
    // Rendering it hidden would still let its history fetch run.
    expect(src).toMatch(/COMPETITOR_RESEARCH_ENABLED && \(\s*<div/);
  });

  it("refuses a run server-side rather than only hiding the button", () => {
    const src = read("app/api/research/runs/route.js");
    expect(src).toMatch(/if \(!COMPETITOR_RESEARCH_ENABLED\)[\s\S]{0,160}status: 503/);
  });

  /**
   * ⚠️ THE AD LIBRARY IS A DIFFERENT FEATURE IN THE SAME PANEL AND STAYS ON. It
   * works, people use it, and the chat card deep-links straight into it.
   */
  describe("the Ad Library is untouched", () => {
    for (const file of [
      "app/api/research/search/route.js",
      "app/api/research/saved/route.js",
      "lib/ai/agents/converse/tools/researchCompetitorAds.js",
      "components/features/chat/OpenResearchPanelCard/OpenResearchPanelCard.jsx",
    ]) {
      it(file, () => expect(read(file)).not.toMatch(FLAG));
    }

    it("is the tab the panel falls back to", () => {
      const src = read("components/features/platform/panels/ResearchPanel/ResearchPanel.jsx");
      expect(src).toContain('COMPETITOR_RESEARCH_ENABLED ? "research" : "library"');
    });
  });
});
