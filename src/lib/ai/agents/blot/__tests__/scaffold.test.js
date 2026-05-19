/**
 * Scaffold smoke tests — verify the unified Blot agent's pieces compose
 * without throwing and produce structurally correct prompts/registries.
 *
 * These do NOT verify behavior against an LLM — that's Phase 1 Day 4's
 * eval harness. These verify wiring: imports resolve, no missing tools,
 * conditional blocks turn on/off as expected.
 */

import { describe, it, expect } from "vitest";
import { buildBlotPrompt } from "../systemPrompt";
import { computeBlotState, runBlot } from "../runBlot";
import { renderActivePlanBlock } from "../contextBlocks/activePlan";

describe("buildBlotPrompt", () => {
  it("returns a prompt containing voice + behavior even with no context", () => {
    const out = buildBlotPrompt({});
    expect(out).toContain("You are Blot");
    expect(out).toContain("VOICE");
    expect(out).toContain("STAY IN SCOPE");
    expect(out).not.toContain("[ACTIVE PLAN");
    expect(out).not.toContain("[CAMPAIGN CONTEXT");
  });

  it("includes [ACTIVE PLAN] when working_draft exists", () => {
    const out = buildBlotPrompt({
      workingDraft: {
        title: "Spring Sale",
        user_inputs: { budget_intent: { confirmed_at: "2026-05-18T00:00:00Z" } },
      },
    });
    expect(out).toContain("[ACTIVE PLAN");
    expect(out).toContain("Spring Sale");
    expect(out).toContain("Budget: ✓");
    expect(out).toContain("Audience: ✗");
  });

  it("includes [CAMPAIGN CONTEXT] when summary provided", () => {
    const out = buildBlotPrompt({ campaignContext: "Campaign: Foo, CPA $12" });
    expect(out).toContain("[CAMPAIGN CONTEXT");
    expect(out).toContain("Campaign: Foo");
  });

  it("includes notification directive when notification type is recommend_*", () => {
    const out = buildBlotPrompt({
      notificationCtx: {
        type: "recommend_scale:campaign:abc-123",
        title: "Scale recommendation",
        body: "Your CPA dropped 30%.",
      },
    });
    expect(out).toContain("[NOTIFICATION");
    expect(out).toContain("ACTION REQUIRED");
    expect(out).toContain("scale_budget");
    expect(out).toContain("abc-123");
  });
});

describe("renderActivePlanBlock", () => {
  it("returns empty string when no working_draft", () => {
    expect(renderActivePlanBlock(null)).toBe("");
    expect(renderActivePlanBlock(undefined)).toBe("");
  });

  it("calls out next required field", () => {
    const out = renderActivePlanBlock({
      title: "Test",
      user_inputs: { product_id_choice: "p1", budget_intent: { confirmed_at: "x" } },
    });
    expect(out).toContain("Next required: Audience");
  });

  it("flags detour count when >= 3", () => {
    const out = renderActivePlanBlock({
      title: "Test",
      user_inputs: { product_id_choice: "p1" },
      detour_count: 4,
    });
    expect(out).toContain("Detour turns since last intake interaction: 4");
  });
});

describe("computeBlotState", () => {
  it("derives hasWorkingDraft from conversation metadata", () => {
    const state = computeBlotState({
      conversation: { metadata: { working_draft: { title: "x" } } },
    });
    expect(state.hasWorkingDraft).toBe(true);
    expect(state.workingDraft.title).toBe("x");
    expect(state.phase).toBe("gather");
  });

  it("returns false when no working_draft", () => {
    const state = computeBlotState({ conversation: { metadata: {} } });
    expect(state.hasWorkingDraft).toBe(false);
    expect(state.phase).toBe(null);
  });
});

describe("runBlot scaffold", () => {
  it("returns scaffold artifacts without throwing", async () => {
    const result = await runBlot({
      conversation: { metadata: {} },
      supabase: null,
      userId: "u",
      conversationId: "c",
      hasCampaignContext: false,
    });
    expect(result.__scaffold).toBe(true);
    expect(typeof result.systemPrompt).toBe("string");
    expect(result.systemPrompt.length).toBeGreaterThan(500);
    expect(result.tools).toBeDefined();
  });
});
