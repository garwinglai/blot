import { describe, it, expect } from "vitest";
import { OBJECTIVE_OPTIONS, objectiveChoices } from "../objectiveOptions";
import { legalOptionsFor } from "@/lib/ads/guardrails/legalOptions";
import { supportedObjectives } from "@/lib/ads/guardrails/supportedObjectives";

/**
 * ⚠️ ONE LIST, OR THE MANUAL PATH BECOMES A DIFFERENT PRODUCT. The campaign
 * settings page used to hold its own copy of the objectives — one entry longer
 * than this one, because it still offered App promotion. So the page a
 * hand-built draft lands on offered a choice the push refuses, and offered a
 * different set of choices from every other surface. It now derives from here
 * (CampaignDetailsSection), and these lock what "here" is allowed to contain.
 */
describe("the objectives Blot offers", () => {
  it("offers only objectives the push will accept", () => {
    for (const o of OBJECTIVE_OPTIONS) {
      expect(supportedObjectives({ objective: o.key }).pass, o.key).toBe(true);
    }
  });

  it("is exactly the set the guardrail calls buildable — no more, no fewer", () => {
    expect(OBJECTIVE_OPTIONS.map((o) => o.key).sort())
      .toEqual([...legalOptionsFor().objectives].sort());
  });

  it("never offers App promotion, which supportedObjectives rejects", () => {
    expect(OBJECTIVE_OPTIONS.map((o) => o.key)).not.toContain("OUTCOME_APP_PROMOTION");
  });

  it("gives every option the words a picker needs", () => {
    for (const o of objectiveChoices()) {
      expect(o.key, "key").toBeTruthy();
      expect(o.label, `${o.key} label`).toBeTruthy();
      expect(o.detail.body, `${o.key} body`).toBeTruthy();
    }
  });
});
