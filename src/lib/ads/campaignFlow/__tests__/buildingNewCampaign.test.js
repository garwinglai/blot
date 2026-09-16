/**
 * The chat's own build outranks the campaign open beside it.
 *
 * Every case is a chat state the route meets with a campaign open in the panel. The
 * answer decides whether that campaign is loaded as the one in play or only named.
 */

import { describe, it, expect } from "vitest";
import { chatIsBuildingNewCampaign } from "../buildingNewCampaign";
import { resolveCampaignPhase, PHASES } from "../phase";

const asked = "2026-09-16T21:48:34.376Z";

describe("a chat building its own campaign", () => {
  // The saved state of the chat where "Create a campaign for @Blot", then "Have Blot
  // generate", was answered with a read of a draft open from a week earlier.
  const handedToBlot = {
    metadata: { mode: "plan", build_method: { choice: "blot", asked_at: asked }, active_product_id: "prod_1" },
  };

  it("does not take the open draft as its subject once Blot has the build", () => {
    expect(chatIsBuildingNewCampaign(handedToBlot)).toBe(true);
  });

  it("walks to intake instead of managing the draft on screen", () => {
    const hasCampaignContext = !chatIsBuildingNewCampaign(handedToBlot);
    expect(resolveCampaignPhase({ hasCampaignContext, activeProductId: "prod_1", campaignIntent: true }))
      .toBe(PHASES.INTAKE);
  });

  it("holds when the owner typed their answer to the card instead of clicking", () => {
    expect(chatIsBuildingNewCampaign({ metadata: { build_method: { asked_at: asked, choice: null } } })).toBe(true);
  });

  it("holds mid-flow, on what the flow saved", () => {
    expect(chatIsBuildingNewCampaign({ metadata: { campaign_research: { product_id: "prod_1" } } })).toBe(true);
    expect(chatIsBuildingNewCampaign({ metadata: { working_draft: { user_inputs: {} } } })).toBe(true);
  });
});

describe("the open campaign stays the subject", () => {
  it("in a chat that has started nothing", () => {
    expect(chatIsBuildingNewCampaign({ metadata: {} })).toBe(false);
    expect(chatIsBuildingNewCampaign(null)).toBe(false);
  });

  it("once this chat's campaign exists", () => {
    expect(chatIsBuildingNewCampaign({ metadata: { build_method: { choice: "blot", asked_at: asked }, active_plan_id: "plan_1" } }))
      .toBe(false);
  });

  // The card's "You build the campaign" opens the builder. The draft made there is
  // what the owner then asks about, so it has to lead.
  it("when the owner chose to build it themselves", () => {
    expect(chatIsBuildingNewCampaign({ metadata: { build_method: { choice: "manual", asked_at: asked } } })).toBe(false);
  });

  it("in a chat pinned to a campaign", () => {
    expect(chatIsBuildingNewCampaign({ metadata: { campaign_id: "camp_1", build_method: { choice: "blot" } } })).toBe(false);
  });
});
