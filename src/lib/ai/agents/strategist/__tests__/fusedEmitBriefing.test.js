import { describe, it, expect, afterEach } from "vitest";
import { buildStrategistPromptParts } from "../systemPrompt";

// The fused-emit briefing is the strategist's chat response paired with the
// CampaignLinkCard. It must follow a fixed three-section shape:
//   1. Summary of inputs (always)
//   2. Critical launch blockers (only when blocker notes fire)
//   3. Things to know (only when other notes fire)
//   close: invite the founder to review + ask questions
//
// These tests verify the prompt directives that drive that shape — not the
// LLM's output, which is exercised by integration / dogfood.

function fusedEmitArgs(overrides = {}) {
  return {
    context: {
      context_snapshot: {
        setup_state: { has_meta: true },
        meta: { pixels: [{ id: "px_1" }], audiences: [] },
        business: { products: [] },
        ...(overrides.contextSnapshot || {}),
      },
      working_draft: {
        user_inputs: {
          pixel_id_choice: "px_1",
          customer_list_choice: "cold_prospecting",
          ...(overrides.userInputs || {}),
        },
        blot_decisions: {
          decision_context: {
            recommendation: {
              primary_path: {
                objective: "OUTCOME_SALES",
                target_cpa_cents: 1800,
                break_even_cpa_cents: 1800,
                expected_outcome: { projected_cpa_cents: 1500 },
                ...(overrides.primaryPath || {}),
              },
            },
            feasibility: { retention_ad_set_viable: false },
          },
          ...(overrides.blotDecisions || {}),
        },
      },
    },
    mode: "plan",
    intent: "plan_action",
    phase: "emit",
    gaps: null,
    userMessage: "Looks good, let's see the plan.",
    mentions: null,
    shouldEmitIntroSummary: false,
    planAlreadyEmitted: true,
  };
}

describe("fused-emit briefing prompt structure", () => {
  const originalThinEnv = process.env.STRATEGIST_PROMPT_THIN;

  afterEach(() => {
    if (originalThinEnv === undefined) delete process.env.STRATEGIST_PROMPT_THIN;
    else process.env.STRATEGIST_PROMPT_THIN = originalThinEnv;
    delete process.env.STRATEGIST_PROMPT_THIN; // default: thin variant
  });

  it("always includes Section 1 summary directive when plan is emitted", () => {
    const { dynamicSuffix } = buildStrategistPromptParts(fusedEmitArgs());
    expect(dynamicSuffix).toContain("Section 1: Summary of inputs");
    expect(dynamicSuffix).toContain("Brief the founder on their plan");
    expect(dynamicSuffix).toContain("plan card carries the detail");
  });

  it("instructs the LLM to skip Sections 2 and 3 when no notes fire", () => {
    // Clean plan: Meta connected, pixel set, profitable, cold prospecting with
    // no list. buildDecisionNotes returns []. But cold prospecting + no list =
    // no_past_buyer_exclusion fires (INFO). To get truly zero notes, add a
    // ready customer list on the account so no_past_buyer_exclusion is skipped.
    const readyList = {
      id: "aud_ready",
      status: "uploaded",
      meta_match_count: 5000,
      meta_delivery_status: 200,
      meta_operation_status: 200,
      meta_match_count_is_floor: false,
    };
    const args = fusedEmitArgs({
      contextSnapshot: {
        setup_state: { has_meta: true },
        meta: { pixels: [{ id: "px_1" }], audiences: [readyList] },
        business: { products: [] },
      },
    });
    const { dynamicSuffix } = buildStrategistPromptParts(args);
    expect(dynamicSuffix).toContain("No notes fired. The plan is clean.");
    expect(dynamicSuffix).toContain("Skip Sections 2 and 3 entirely");
  });

  it("surfaces no_meta_connection in the critical-blockers bucket", () => {
    const args = fusedEmitArgs({
      contextSnapshot: {
        setup_state: { has_meta: false },
        meta: { pixels: [], audiences: [] },
        business: { products: [] },
      },
    });
    const { dynamicSuffix } = buildStrategistPromptParts(args);
    expect(dynamicSuffix).toContain("Critical launch blockers (Section 2):");
    expect(dynamicSuffix).toContain("Meta isn't connected");
    // no_meta_connection title appears under the blockers bucket, NOT under
    // things-to-know. The order in the rendered prompt matters.
    const blockerIdx = dynamicSuffix.indexOf("Critical launch blockers (Section 2):");
    const thingsIdx = dynamicSuffix.indexOf("Things to know (Section 3):");
    const metaTitleIdx = dynamicSuffix.indexOf("Meta isn't connected");
    expect(metaTitleIdx).toBeGreaterThan(blockerIdx);
    if (thingsIdx > -1) {
      expect(metaTitleIdx).toBeLessThan(thingsIdx);
    }
  });

  it("surfaces pixel_required_missing in the critical-blockers bucket", () => {
    const args = fusedEmitArgs({
      contextSnapshot: {
        setup_state: { has_meta: true },
        meta: { pixels: [], audiences: [] },
        business: { products: [] },
      },
      userInputs: { pixel_id_choice: null, customer_list_choice: "cold_prospecting" },
    });
    const { dynamicSuffix } = buildStrategistPromptParts(args);
    expect(dynamicSuffix).toContain("Critical launch blockers (Section 2):");
    expect(dynamicSuffix).toContain("Pixel needed before launch");
  });

  it("routes non-blocker notes (e.g. no_past_buyer_exclusion) into Section 3", () => {
    // Meta connected, pixel set, cold prospecting with no list on the account
    // → no_past_buyer_exclusion (INFO) fires, no blocker notes.
    const { dynamicSuffix } = buildStrategistPromptParts(fusedEmitArgs());
    expect(dynamicSuffix).toContain("Things to know (Section 3):");
    expect(dynamicSuffix).toContain("Past buyers aren't being excluded");
    // Bucket header is markdown-bolded (**...**); use regex to bridge the asterisks.
    expect(dynamicSuffix).toMatch(/Critical launch blockers \(Section 2\):\*?\*? none fired/);
  });

  it("renders both blocker and things-to-know sections when both fire", () => {
    const args = fusedEmitArgs({
      contextSnapshot: {
        setup_state: { has_meta: false }, // → no_meta_connection (blocker)
        meta: { pixels: [], audiences: [] },
        business: { products: [] },
      },
      // Cold prospecting with no list → no_past_buyer_exclusion (info)
    });
    const { dynamicSuffix } = buildStrategistPromptParts(args);
    expect(dynamicSuffix).toContain("Critical launch blockers (Section 2):");
    expect(dynamicSuffix).toContain("Meta isn't connected");
    expect(dynamicSuffix).toContain("Things to know (Section 3):");
    expect(dynamicSuffix).toContain("Past buyers aren't being excluded");
  });

  it("retains the new length target (80-150 words clean, 200-280 with notes)", () => {
    const { dynamicSuffix } = buildStrategistPromptParts(fusedEmitArgs());
    expect(dynamicSuffix).toContain("80 to 150 words");
    expect(dynamicSuffix).toContain("200 to 280 words");
  });

  it("forbids re-explaining plan structure (plan card carries that)", () => {
    const { dynamicSuffix } = buildStrategistPromptParts(fusedEmitArgs());
    expect(dynamicSuffix).toMatch(/Do NOT re-explain plan structure/);
  });

  it("forbids the day-1-3 learning-phase walk-through (was a required beat in the old template)", () => {
    const { dynamicSuffix } = buildStrategistPromptParts(fusedEmitArgs());
    expect(dynamicSuffix).toMatch(/Do NOT include the day-1-3 learning-phase walk-through/);
  });
});
