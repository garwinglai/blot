/**
 * The campaign is one shot, and these are the wires that make it one.
 *
 * ⚠️ WHAT THIS EXISTS TO CATCH. Owner call 2026-09-18 collapsed three steps into the build
 * turn: where a lead campaign's leads go, the strategy put up for approval, and the image
 * prompts put up for approval. Each removal is one line somewhere, and putting any of them
 * back is one line too — a tool handed to the wrong step, a gap added to the blocking list,
 * an /action/go in a brief. None of those fail loudly. They just cost the owner a round
 * trip, which is the whole thing this change bought.
 *
 * A SOURCE GUARD where the wiring is a string, and a real call where it isn't.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { ASKED_GAP_IDS } from "../research/gaps";

const read = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const TOOLS = read("src/lib/ai/agents/blot/simple/buildSimpleTools.js");
const RUN_BLOT = read("src/lib/ai/agents/blot/runBlot.js");
const ORCHESTRATION = read("src/components/features/platform/PersistentChatPanel/useChatOrchestration.js");

describe("the build step writes the strategy and builds it", () => {

  // Both tools were deleted with the steps that called them. A registration surviving
  // would hand the model a door back into an approval round trip.
  it("offers no tool for drafting or approving a picture in chat", () => {
    expect(TOOLS).not.toContain("propose_ad_scenes");
    expect(TOOLS).not.toContain("confirm_ad_scenes");
  });
});

describe("the panel opens when the work starts", () => {


  // ⚠️ IT IS STATE, NOT AN EVENT, AND THAT IS THE WHOLE BUG IT FIXES. The chat used to
  // announce the build with a `blot:campaign-building` window event and THEN open the
  // panel. On the path that matters — panel closed, which is the entire reason the
  // feature exists — the panel mounted a tick after the dispatch, so its listener never
  // existed and the only copy of the signal was gone for good. The chat showed a build
  // running and the panel showed nothing, for the full two to three minutes.
  //
  // A listener that mounts late is exactly what a unit test without a DOM cannot stage,
  // so this guards the deleted mechanism instead: the seam is `campaignBuilding` on
  // WorkspaceContext, which a panel mounting at any time simply reads. What the row
  // itself says is covered in CampaignsPanel/__tests__/BlotBuildingRow.test.js.
  it("hands the panel state to read, not an event it has to have been listening for", () => {
    expect(ORCHESTRATION).toContain("setCampaignBuilding({ productName");
    expect(ORCHESTRATION).toContain('openPanel("campaigns", { listTab: "drafts" })');
    expect(ORCHESTRATION, "the window event lost the signal whenever the panel was shut")
      .not.toContain("blot:campaign-building");
  });

  it("clears the row only on the turn that put it up", () => {
    // Without the `was` guard an unconditional clear takes down a row the "+ Campaign"
    // path raised, and an unconditional set re-opens the panel on every render.
    expect(ORCHESTRATION).toContain("if (was) setCampaignBuilding(null)");
    expect(ORCHESTRATION).toContain("if (was) return;");
  });
});

