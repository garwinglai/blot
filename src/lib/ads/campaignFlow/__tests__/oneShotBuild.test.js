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
import { PHASES, phaseSettings, resolveCampaignPhase } from "../phase";
import { ASKED_GAP_IDS } from "../research/gaps";

const read = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const TOOLS = read("src/lib/ai/agents/blot/simple/buildSimpleTools.js");
const RUN_BLOT = read("src/lib/ai/agents/blot/runBlot.js");
const ORCHESTRATION = read("src/components/features/platform/PersistentChatPanel/useChatOrchestration.js");

describe("the build step writes the strategy and builds it", () => {
  /**
   * ⚠️ WHICH STEP HOLDS WHICH TOOL IS NO LONGER A STRING, SO IT IS NO LONGER GREPPED FOR
   * HERE. It used to be two tables — names per phase, factories by name — and this file
   * pattern-matched the names half. That is exactly how it went wrong: the assets step's
   * tool was deleted, its factory went, the NAME stayed, and a regex over the name list
   * could not tell. It is one table now, and simple/__tests__/stepTools.test.js BUILDS
   * every phase's tools for real, which catches a dead name that no pattern can.
   */
  it("registers no step that no longer exists", () => {
    for (const gone of ["PHASES.STRATEGY", "PHASES.CREATIVES", "PHASES.DESTINATION"]) {
      expect(TOOLS, gone).not.toContain(gone);
    }
  });

  // Both tools were deleted with the steps that called them. A registration surviving
  // would hand the model a door back into an approval round trip.
  it("offers no tool for drafting or approving a picture in chat", () => {
    expect(TOOLS).not.toContain("propose_ad_scenes");
    expect(TOOLS).not.toContain("confirm_ad_scenes");
  });
});

describe("the panel opens when the work starts", () => {
  // Emitted BEFORE the stream, not after the plan: the whole point is that the owner sees
  // something during the minutes the turn takes, not once it is over.
  it("is announced by the build turn itself", () => {
    expect(RUN_BLOT).toContain('if (phaseRun.buildsCampaign) emitSSE({ type: "plan_pending"');
    expect(RUN_BLOT.indexOf('type: "plan_pending"')).toBeLessThan(RUN_BLOT.indexOf("const stream = assembles ? assembledTurn() : chatStreamUnified("));
  });

  it("only the build turn claims it", () => {
    expect(phaseSettings(PHASES.BUILD).buildsCampaign).toBe(true);
    expect(phaseSettings(PHASES.GAPS).buildsCampaign).toBe(false);
    expect(phaseSettings(PHASES.INTAKE).buildsCampaign).toBe(false);
  });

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

describe("what the owner is asked", () => {
  const research = (gaps) => ({ product_id: "p1", gaps, continued_without_at: null });
  // A strategy on record skips the choices, so only the gaps are left to decide the step.
  const strategy = { version: 2, product_id: "p1", current: 1, versions: [{ n: 1, strategy: { ads: [] } }] };
  const at = (gaps) => resolveCampaignPhase({ campaignIntent: true, activeProductId: "p1", research: research(gaps), strategy });

  // Product, budget and goal, then anything that would leave nothing real to plan from.
  // Every other question is answered in the handoff instead.
  it("stops for the asked gaps and nothing else", () => {
    expect(at([])).toBe(PHASES.BUILD);
    expect(at([{ id: "margin" }, { id: "voice" }, { id: "pixel_choice" }, { id: "past_campaign_choice" }])).toBe(PHASES.BUILD);
    for (const id of ASKED_GAP_IDS) expect(at([{ id }]), id).toBe(PHASES.GAPS);
  });

  // ⚠️ The two economics ones were briefly demoted to the handoff, which priced a
  // subscription campaign on a single payment. Only the owner has these numbers.
  it("keeps the asked list to the five that earn it", () => {
    expect([...ASKED_GAP_IDS].sort()).toEqual([
      "ad_account_choice", "customer_lifetime", "lead_value", "meta_connection", "pixel_mapping",
    ]);
  });
});
