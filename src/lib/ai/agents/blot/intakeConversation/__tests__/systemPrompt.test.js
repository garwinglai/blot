/**
 * Intake conversation system prompt — structure tests.
 *
 * These pin the SHAPE of the prompt so structural regressions are caught
 * in CI. They do not validate LLM output (that's the live eval harness).
 * The aim: lock in the [LOCKED IN] / [JUST SUBMITTED] / [NEXT TOPIC]
 * sections, the banned-openers list, and per-field topic facts so future
 * edits to systemPrompt.js can't silently drop them.
 */

import { describe, it, expect } from "vitest";
import { buildIntakeConversationPrompt } from "../systemPrompt";

describe("buildIntakeConversationPrompt", () => {
  describe("base structure", () => {
    it("includes BLOT_VOICE", () => {
      const out = buildIntakeConversationPrompt({});
      expect(out).toContain("You are Blot");
      expect(out).toContain("VOICE");
    });

    it("includes the intake conversation directives", () => {
      const out = buildIntakeConversationPrompt({});
      expect(out).toContain("[INTAKE CONVERSATION");
      expect(out).toContain("Senior creative strategist");
    });

    it("includes banned-openers list — the templated patterns we're replacing", () => {
      const out = buildIntakeConversationPrompt({});
      expect(out).toContain("Banned openers");
      expect(out).toContain("Let's set the X");
      expect(out).toContain("Next up: X");
      expect(out).toContain("Now we need X");
      expect(out).toContain("Let me X");
    });

    it("includes hard rules against re-asking and tool calls", () => {
      const out = buildIntakeConversationPrompt({});
      expect(out).toContain("Never re-ask anything in [LOCKED IN]");
      expect(out).toContain("Never call any tool");
    });

    it("includes today line for date grounding", () => {
      const out = buildIntakeConversationPrompt({});
      expect(out).toMatch(/TODAY:/);
    });
  });

  describe("[LOCKED IN] block", () => {
    it("says '(nothing yet)' when working_draft is empty", () => {
      const out = buildIntakeConversationPrompt({
        workingDraft: { user_inputs: {} },
      });
      expect(out).toContain("[LOCKED IN]");
      expect(out).toContain("(nothing yet");
    });

    it("lists only filled required fields", () => {
      const out = buildIntakeConversationPrompt({
        workingDraft: {
          user_inputs: {
            product_id_choice: "abc-123",
            budget_intent: { confirmed_at: "2026-05-19T00:00:00Z", daily_cents: 5000 },
          },
        },
      });
      expect(out).toContain("[LOCKED IN");
      expect(out).toContain("Product:");
      expect(out).toContain("Budget:");
      // Unfilled fields should NOT appear in [LOCKED IN] — they're the next topic
      expect(out).not.toMatch(/Audience: \w+/);
      expect(out).not.toMatch(/Geo: \w+/);
    });

    it("summarizes object values with confirmed_at stripped", () => {
      const out = buildIntakeConversationPrompt({
        workingDraft: {
          user_inputs: {
            budget_intent: { confirmed_at: "2026-05-19T00:00:00Z", daily_cents: 5000, duration_days: 14 },
          },
        },
      });
      // The summary should include the meaningful fields but skip the timestamp.
      expect(out).toContain("daily_cents");
      expect(out).not.toContain("2026-05-19T00:00:00Z");
    });
  });

  describe("[JUST SUBMITTED] block", () => {
    it("is absent when no justSubmittedField is passed", () => {
      const out = buildIntakeConversationPrompt({});
      expect(out).not.toContain("[JUST SUBMITTED]");
    });

    it("is present and names the field when passed", () => {
      const out = buildIntakeConversationPrompt({
        workingDraft: { user_inputs: { product_id_choice: "abc-123" } },
        justSubmittedField: "product_id_choice",
      });
      expect(out).toContain("[JUST SUBMITTED]");
      expect(out).toContain("Product:");
      expect(out).toContain("Open by acknowledging this specifically");
    });
  });

  describe("[NEXT TOPIC] block — per field", () => {
    it("budget_intent: includes budget rec numbers when provided", () => {
      const out = buildIntakeConversationPrompt({
        nextField: "budget_intent",
        budgetRec: {
          recommended_daily_cents: 4000,
          recommended_duration_days: 7,
          break_even_cpa_cents: 18000,
          projected_cpa_cents: 15000,
          aov_cents: 90000,
          margin_pct: 20,
          precision_tier: "personalized",
        },
      });
      expect(out).toContain("[NEXT TOPIC: Budget]");
      expect(out).toContain("Recommended daily: $40");
      expect(out).toContain("Recommended duration: 7 days");
      expect(out).toContain("Break-even per customer: $180");
      expect(out).toContain("Projected cost per customer at recommended daily: $150");
      expect(out).toContain("Profitable at projection: yes");
      expect(out).toContain("Precision: personalized");
    });

    it("budget_intent: flags unprofitable projection", () => {
      const out = buildIntakeConversationPrompt({
        nextField: "budget_intent",
        budgetRec: {
          recommended_daily_cents: 4000,
          break_even_cpa_cents: 10000,
          projected_cpa_cents: 30000,
        },
      });
      expect(out).toContain("Profitable at projection: NO");
    });

    it("budget_intent: notes AOV fallback when product_price was used", () => {
      const out = buildIntakeConversationPrompt({
        nextField: "budget_intent",
        budgetRec: {
          recommended_daily_cents: 4000,
          aov_source: "product_price",
        },
      });
      expect(out).toContain("AOV fell back to product price");
    });

    it("product_id_choice: summarizes catalog when products exist", () => {
      const out = buildIntakeConversationPrompt({
        nextField: "product_id_choice",
        contextSnapshot: {
          business: {
            products: [
              { name: "Premium Snowboard", aov_cents: 90000, margin_pct: 20 },
              { name: "Wax Kit", aov_cents: 4000, margin_pct: 60 },
            ],
          },
        },
      });
      expect(out).toContain("[NEXT TOPIC: Product]");
      expect(out).toContain("Catalog has 2 product(s)");
      expect(out).toContain("Premium Snowboard");
      expect(out).toContain("$900 AOV");
      expect(out).toContain("20% margin");
    });

    it("product_id_choice: handles empty catalog", () => {
      const out = buildIntakeConversationPrompt({
        nextField: "product_id_choice",
        contextSnapshot: { business: { products: [] } },
      });
      expect(out).toContain("No products in the catalog yet");
    });

    it("customer_list_choice: surfaces cohort signal when repeat buyers exist", () => {
      const out = buildIntakeConversationPrompt({
        nextField: "customer_list_choice",
        contextSnapshot: {
          meta: { audiences: [{ id: "a1", name: "Customers" }] },
          cohort: { has_repeat_buyers: true },
        },
      });
      expect(out).toContain("[NEXT TOPIC: Audience]");
      expect(out).toContain("Repeat-buyer cohort exists");
    });

    it("geo_intent: surfaces saved default and business country", () => {
      const out = buildIntakeConversationPrompt({
        nextField: "geo_intent",
        contextSnapshot: {
          business: {
            location: { country: "US" },
            campaign_defaults: { geo: { intent: { country_code: "US", scope: "national" } } },
          },
        },
      });
      expect(out).toContain("[NEXT TOPIC: Geo]");
      expect(out).toContain("Saved default geo");
      expect(out).toContain("Business country: US");
    });

    it("pixel_id_choice: differentiates one-pixel vs multi-pixel cases", () => {
      const oneOut = buildIntakeConversationPrompt({
        nextField: "pixel_id_choice",
        contextSnapshot: { meta: { pixels: [{ id: "p1", name: "Site" }] } },
      });
      expect(oneOut).toContain("One pixel");

      const manyOut = buildIntakeConversationPrompt({
        nextField: "pixel_id_choice",
        contextSnapshot: { meta: { pixels: [{ id: "p1" }, { id: "p2" }] } },
      });
      expect(manyOut).toContain("2 pixels available");
    });
  });

  describe("plan_start mode", () => {
    it("emits plan-start-specific directives", () => {
      const out = buildIntakeConversationPrompt({ mode: "plan_start" });
      expect(out).toContain("THIS TURN — PLAN START");
      expect(out).toContain("setup card renders below");
    });

    it("does NOT include [NEXT TOPIC] block in plan_start mode", () => {
      const out = buildIntakeConversationPrompt({
        mode: "plan_start",
        nextField: "product_id_choice",
        contextSnapshot: { business: { products: [{ name: "Test", price_cents: 1000 }] } },
      });
      // The directives mention "[NEXT TOPIC]" as a reference — only the
      // actual block header (with a field label) should be absent.
      expect(out).not.toMatch(/\[NEXT TOPIC: \w+\]/);
    });
  });

  describe("[PRODUCT IN FOCUS] block", () => {
    it("is absent when no product is locked in", () => {
      const out = buildIntakeConversationPrompt({
        workingDraft: { user_inputs: {} },
        contextSnapshot: { business: { products: [{ id: "p1", name: "Snowboard" }] } },
      });
      expect(out).not.toContain("[PRODUCT IN FOCUS]");
    });

    it("renders product name + economics when product_id_choice matches a catalog row", () => {
      const out = buildIntakeConversationPrompt({
        workingDraft: { user_inputs: { product_id_choice: "p1" } },
        contextSnapshot: {
          business: {
            products: [
              { id: "p1", name: "Premium Snowboard", aov_cents: 90000, margin_pct: 20, product_type: "physical" },
            ],
          },
        },
      });
      expect(out).toContain("[PRODUCT IN FOCUS]");
      expect(out).toContain("Name: Premium Snowboard");
      expect(out).toContain("AOV: $900");
      expect(out).toContain("Margin: 20%");
      expect(out).toContain("Type: physical");
    });

    it("falls back to price when no AOV stored", () => {
      const out = buildIntakeConversationPrompt({
        workingDraft: { user_inputs: { product_id_choice: "p1" } },
        contextSnapshot: {
          business: {
            products: [{ id: "p1", name: "Wax Kit", price_cents: 4000, margin_pct: 60 }],
          },
        },
      });
      expect(out).toContain("Price: $40 (no AOV stored)");
    });

    it("resolves product_id_choice when stored as an object with product_id", () => {
      const out = buildIntakeConversationPrompt({
        workingDraft: { user_inputs: { product_id_choice: { product_id: "p1" } } },
        contextSnapshot: {
          business: { products: [{ id: "p1", name: "Snowboard" }] },
        },
      });
      expect(out).toContain("Name: Snowboard");
    });

    it("is absent when product_id_choice doesn't match any catalog row (stale draft)", () => {
      const out = buildIntakeConversationPrompt({
        workingDraft: { user_inputs: { product_id_choice: "nonexistent" } },
        contextSnapshot: { business: { products: [{ id: "p1", name: "Other" }] } },
      });
      expect(out).not.toContain("[PRODUCT IN FOCUS]");
    });
  });

  describe("[BUSINESS CONTEXT] block", () => {
    it("is absent when no context snapshot", () => {
      const out = buildIntakeConversationPrompt({});
      // The directives mention "[BUSINESS CONTEXT] blocks" — only the actual
      // block header (followed by indented rows) should be absent.
      expect(out).not.toMatch(/\[BUSINESS CONTEXT\]\n {2}/);
    });

    it("renders brand + industry when present", () => {
      const out = buildIntakeConversationPrompt({
        contextSnapshot: {
          business: { brand_name: "Acme Skis", industry: "Sporting Goods", location: { country: "US" } },
        },
      });
      expect(out).toContain("[BUSINESS CONTEXT]");
      expect(out).toContain("Acme Skis");
      expect(out).toContain("Sporting Goods");
      expect(out).toContain("Country: US");
    });
  });
});
