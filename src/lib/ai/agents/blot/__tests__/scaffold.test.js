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
import { computeBlotState, runBlot, buildPlanProposalNudge } from "../runBlot";
import { buildBlotTools } from "../toolRegistry";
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
    // Product is the other required field; audience/geo are no longer rows.
    expect(out).toContain("Product: ✗");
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

  it("does NOT include [PENDING INTAKE CARD] when no card is pending", () => {
    const out = buildBlotPrompt({});
    expect(out).not.toContain("[PENDING INTAKE CARD]");
  });

  it("includes [PENDING INTAKE CARD] with the right pointer prose when a card is pending", () => {
    // Dogfood scenario: budget card already surfaced, user typed "$500/day"
    // in chat. The LLM must NOT call request_intake_card again, must
    // persist via extract_budget_intent, and must tell the user to click
    // Resume on the planning pill to find the existing card (which is
    // ABOVE the new prose, not below).
    const out = buildBlotPrompt({
      latestPendingIntakeCardType: "budget_schedule",
    });
    expect(out).toContain("[PENDING INTAKE CARD]");
    expect(out).toContain("budget card is already pending");
    expect(out).toContain("sits ABOVE this turn's prose");
    expect(out).toContain("DO NOT call request_intake_card");
    expect(out).toContain("extract_budget_intent");
    expect(out).toContain("click Resume on the planning pill");
    // Specifically forbid the wrong-direction pointer from the dogfood bug.
    expect(out).toContain('DO NOT say "in the card below"');
  });

  it("[PENDING INTAKE CARD] resolves the right extract tool per card_type", () => {
    // Each intake field has its own extract/update tool. The block names
    // the matching tool inline so the LLM doesn't have to scroll back to
    // the activePlan catch-all rule.
    const budget = buildBlotPrompt({ latestPendingIntakeCardType: "budget_schedule" });
    expect(budget).toContain("extract_budget_intent");

    const geo = buildBlotPrompt({ latestPendingIntakeCardType: "geo" });
    expect(geo).toContain("update_geo");

    const audience = buildBlotPrompt({ latestPendingIntakeCardType: "customer_list" });
    expect(audience).toContain("update_customer_list_choice");

    const pricing = buildBlotPrompt({ latestPendingIntakeCardType: "product_pricing" });
    expect(pricing).toContain("extract_product_pricing");
    // Pricing's plain-language label is "product economics" so the prose
    // pointer reads naturally ("click Resume to confirm in the product
    // economics card").
    expect(pricing).toContain("product economics card");
  });

  it("[PENDING INTAKE CARD] uses plain-language labels matching the planning pill", () => {
    // The block's prose pointer ("the X card") should match what the user
    // sees on the planning pill checklist, so cross-references read
    // naturally. Verify a couple of representative card types.
    const audience = buildBlotPrompt({ latestPendingIntakeCardType: "customer_list" });
    expect(audience).toContain("audience card");

    const pixel = buildBlotPrompt({ latestPendingIntakeCardType: "meta_pixel" });
    expect(pixel).toContain("pixel card");
  });

  describe("[NEXT TOPIC] mid-plan budget guidance", () => {
    // Regression — before this block, the free-form chat path used
    // request_intake_card's chat_reasoning desc (THIN: "default to 2-3
    // paragraphs, bullets are RARE"), while the intake-submit path used
    // intakeConversation's NEXT TOPIC block (sections + bullets + math
    // + learning-phase reasoning + stated-budget evaluation). Founders
    // saw inconsistent budget output. Now both paths share the same
    // mandate, rendered from a shared module.
    const workingDraft = {
      title: "Snowboard campaign",
      user_inputs: { product_id_choice: "prod-1" },
    };
    const contextSnapshot = {
      business: { industry: "Sporting Goods", products: [{ id: "prod-1", name: "Snowboard" }] },
      meta: {},
    };

    it("omits [NEXT TOPIC] when intakeNextField is null (non-plan turns)", () => {
      const out = buildBlotPrompt({
        workingDraft,
        intakeContextSnapshot: contextSnapshot,
        intakeBudgetRec: null,
        intakeNextField: null,
      });
      expect(out).not.toContain("[NEXT TOPIC");
    });

    it("renders [NEXT TOPIC: Budget] with the structured math mandate when next step is budget_intent", () => {
      const budgetRec = {
        recommended_daily_cents: 5000,
        break_even_cpa_cents: 18000,
        target_cpa_cents: 12600,
        projected_cpa_cents: 8000,
        aov_cents: 90000,
        margin_pct: 20,
        projected_source: "funnel_estimator_sourced",
        projected_confidence: "low",
      };
      const out = buildBlotPrompt({
        workingDraft,
        intakeContextSnapshot: contextSnapshot,
        intakeBudgetRec: budgetRec,
        intakeNextField: "budget_intent",
      });
      // The shared block mandates sections + bullets + math + learning
      // phase. Spot-check a few load-bearing phrases that prove the same
      // mandate as the intakeConversation path is in effect here.
      expect(out).toContain("[NEXT TOPIC: Budget]");
      expect(out).toContain("STRUCTURE THIS TURN AS SECTIONS + BULLETS");
      expect(out).toContain("Meta needs roughly 50 sales a week");
      expect(out).toContain("Recommended daily ad spend: $50/day");
      expect(out).toContain("Break-even cost per customer: $180");
    });

    it("renders the stated-budget evaluation branch when user already named a budget", () => {
      const workingDraftWithStatedBudget = {
        title: "Snowboard campaign",
        user_inputs: {
          product_id_choice: "prod-1",
          budget_intent: { amount_cents: 6000, period: "daily" },
        },
      };
      const budgetRec = {
        recommended_daily_cents: 25000,
        break_even_cpa_cents: 18000,
        projected_cpa_cents: 35000,
        aov_cents: 90000,
        margin_pct: 20,
      };
      const out = buildBlotPrompt({
        workingDraft: workingDraftWithStatedBudget,
        intakeContextSnapshot: contextSnapshot,
        intakeBudgetRec: budgetRec,
        intakeNextField: "budget_intent",
      });
      expect(out).toContain("THEY ALREADY STATED A BUDGET");
      expect(out).toContain("User-stated budget");
    });

    it("renders [NEXT TOPIC: Audience] for customer_list_choice without the budget math block", () => {
      const out = buildBlotPrompt({
        workingDraft,
        intakeContextSnapshot: contextSnapshot,
        intakeBudgetRec: null,
        intakeNextField: "customer_list_choice",
      });
      expect(out).toContain("[NEXT TOPIC: Audience]");
      expect(out).not.toContain("STRUCTURE THIS TURN AS SECTIONS + BULLETS");
    });
  });
});

describe("renderActivePlanBlock", () => {
  it("returns empty string when no working_draft", () => {
    expect(renderActivePlanBlock(null)).toBe("");
    expect(renderActivePlanBlock(undefined)).toBe("");
  });

  it("calls out next required field", () => {
    // Product set, budget missing → budget is the next (and last) required gap.
    const out = renderActivePlanBlock({
      title: "Test",
      user_inputs: { product_id_choice: "p1" },
    });
    expect(out).toContain("Next required: Budget");
  });

  it("flags detour count when >= 3", () => {
    const out = renderActivePlanBlock({
      title: "Test",
      user_inputs: { product_id_choice: "p1" },
      detour_count: 4,
    });
    expect(out).toContain("Detour turns since last intake interaction: 4");
  });

  it("instructs the LLM that budget is conversational (set_budget, no card)", () => {
    // Budget is gathered in chat now — the LLM talks the number through, always
    // recommends, and calls set_budget on agreement. There is no budget card.
    const out = renderActivePlanBlock({
      title: "Test",
      user_inputs: { product_id_choice: "p1" },
    });
    expect(out).toContain("BUDGET is conversational");
    expect(out).toContain("set_budget");
    expect(out).toContain("recommendation");
    // Soft fields (audience/geo/pixel) are non-blocking, not cards.
    expect(out).toContain("NON-BLOCKING");
  });

  it("instructs the LLM not to resurface a product card already pending", () => {
    // Duplicate-card guard: if a product card is already pending, the LLM
    // should reference it rather than re-request and stack a second card.
    const out = renderActivePlanBlock({
      title: "Test",
      user_inputs: { product_id_choice: "p1" },
    });
    expect(out).toContain("already pending");
    expect(out).toContain("do NOT call request_intake_card again");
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

  // Regression: after a plan is generated, working_draft is cleared to null and
  // active_plan_id is persisted. The [NEW CAMPAIGN GUARD] + suggest_new_campaign
  // must still activate in that state — otherwise "create another campaign" in
  // the same chat starts a second intake instead of pointing to a fresh chat.
  it("marks hasPlanInConversation when a plan is generated (working_draft cleared)", () => {
    const state = computeBlotState({
      conversation: { metadata: { active_plan_id: "plan-abc-123", working_draft: null } },
    });
    expect(state.hasWorkingDraft).toBe(false);
    expect(state.hasGeneratedPlan).toBe(true);
    expect(state.hasPlanInConversation).toBe(true);
  });

  it("marks hasPlanInConversation when intake is in progress (working_draft set)", () => {
    const state = computeBlotState({
      conversation: { metadata: { working_draft: { title: "x" } } },
    });
    expect(state.hasPlanInConversation).toBe(true);
  });

  it("leaves hasPlanInConversation false on a cold chat (no plan, no draft)", () => {
    const state = computeBlotState({ conversation: { metadata: {} } });
    expect(state.hasPlanInConversation).toBe(false);
  });
});

describe("[NEW CAMPAIGN GUARD] activation", () => {
  it("renders the guard block when a plan is generated (working_draft cleared)", () => {
    const state = computeBlotState({
      conversation: { metadata: { active_plan_id: "plan-abc-123", working_draft: null } },
    });
    const out = buildBlotPrompt({ hasPlanInConversation: state.hasPlanInConversation });
    expect(out).toContain("[NEW CAMPAIGN GUARD]");
    expect(out).toContain("suggest_new_campaign");
  });

  it("omits the guard block on a cold chat", () => {
    const out = buildBlotPrompt({ hasPlanInConversation: false });
    expect(out).not.toContain("[NEW CAMPAIGN GUARD]");
  });

  it("registers suggest_new_campaign as a tool once a plan is generated", () => {
    const state = computeBlotState({
      conversation: { metadata: { active_plan_id: "plan-abc-123", working_draft: null } },
    });
    const tools = buildBlotTools({ conversation: { metadata: {} } }, state);
    expect(tools).toHaveProperty("suggest_new_campaign");
  });

  it("does NOT register suggest_new_campaign on a cold chat", () => {
    const state = computeBlotState({ conversation: { metadata: {} } });
    const tools = buildBlotTools({ conversation: { metadata: {} } }, state);
    expect(tools).not.toHaveProperty("suggest_new_campaign");
  });
});

describe("runBlot exports", () => {
  it("exposes runBlot + computeBlotState as functions", () => {
    expect(typeof runBlot).toBe("function");
    expect(typeof computeBlotState).toBe("function");
  });
});

describe("buildPlanProposalNudge", () => {
  it("names both audience + geo defaults when neither is set, and asks for creatives", () => {
    const out = buildPlanProposalNudge({ user_inputs: {} });
    expect(out).toContain("cold prospecting for the audience");
    expect(out).toContain("US-wide targeting");
    expect(out).toContain("easy to change in the plan");
    // No creatives shared → the upload/Canva/generate ask.
    expect(out).toContain("Got creatives ready?");
    expect(out).toMatch(/Canva/);
    expect(out).toMatch(/generate ad variations/);
  });

  it("omits a default from the line once the user has set it", () => {
    const out = buildPlanProposalNudge({
      user_inputs: { customer_list_choice: "list_123", geo_intent: { country_code: "US" } },
    });
    expect(out).not.toContain("cold prospecting");
    expect(out).not.toContain("US-wide targeting");
    // Still asks about creatives.
    expect(out).toContain("Got creatives ready?");
  });

  it("acknowledges a shared image instead of asking, when assets exist", () => {
    const out = buildPlanProposalNudge({
      user_inputs: { asset_ids: ["asset_1"] },
    });
    expect(out).toContain("image you shared");
    expect(out).not.toContain("Got creatives ready?");
  });
});
