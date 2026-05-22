/**
 * Intake conversation system prompt — structure tests.
 *
 * These pin the SHAPE of the prompt so structural regressions are caught
 * in CI. They do not validate LLM output (that's the live eval harness).
 *
 * What's intentionally NOT tested:
 *   - Specific voice example phrasing — past versions of this file
 *     hard-coded 6+ voice examples per turn and the LLM converged on
 *     copying them. The new prompt has no voice examples on purpose.
 *   - Banned-openers list — paradoxically teaching the model what NOT to
 *     say teaches it the shape. Removed.
 *   - "1-3 sentence" caps — length matches stakes now, not a hard cap.
 *
 * What IS tested:
 *   - Block structure (USER CONFIRMED / DEFAULTS APPLIED / NEXT TOPIC /
 *     PRODUCT IN FOCUS / BUSINESS CONTEXT).
 *   - Data values render correctly (numbers, sources, casual phrasing).
 *   - Provenance: prefilled fields go in DEFAULTS APPLIED, not USER
 *     CONFIRMED. Confirmed fields go the other way.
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

    it("includes BLOT_FORMAT (shared response-format guidance)", () => {
      // The campaign-planning intake path was missing BLOT_FORMAT — the shared
      // RESPONSE FORMAT block used by the unified Blot agent + the campaign
      // analyst. Without it, the LLM had no formatting guidance and either
      // over-decorated short turns or under-formatted longer ones.
      const out = buildIntakeConversationPrompt({});
      expect(out).toContain("RESPONSE FORMAT");
      expect(out).toContain("OPEN CONVERSATIONALLY");
    });

    it("defaults to prose for intake turns without imposing a prose-only override", () => {
      // Prior version said "Prose only this turn — no headings, no bullet
      // lists, no markdown structure." That was too restrictive — it stripped
      // the model's ability to use structure when content earns it (dense
      // math, parallel comparisons).
      //
      // The replacement follows Anthropic's prompt-engineering guidance: tell
      // Claude what TO do (default to prose) rather than what NOT to do, and
      // name the specific triggers that permit structure (parallel items,
      // dense math, comparable rows). Source:
      //   platform.claude.com/docs/.../claude-prompting-best-practices
      const out = buildIntakeConversationPrompt({});
      expect(out).not.toContain("Prose only this turn");
      expect(out).not.toContain("no headings, no bullet lists, no markdown structure");
      // Positive directive — what TO do.
      expect(out).toContain("Default to flowing prose for intake turns");
      // Explicit triggers for when structure earns its place.
      expect(out).toContain("three or more truly parallel items");
      // Scoped exception for the budget turn.
      expect(out).toContain("budget turn has its own explicit structure mandate");
    });

    it("mandates a structured sections-and-bullets shape on the budget turn", () => {
      // Earlier this test guarded against the inverse — a prior version said
      // "Don't dump these as a list — work them into prose." We've now swung
      // the other way for the budget turn specifically: the math is dense
      // enough that scanning beats reading, so the prompt prescribes a
      // sections + bullets shape with bold section headers. Other turns
      // still keep "Formatting is your call" — this structure mandate is
      // scoped to budget_intent.
      const out = buildIntakeConversationPrompt({
        nextField: "budget_intent",
        budgetRec: { recommended_daily_cents: 8000 },
      });
      expect(out).not.toContain("Don't dump these as a list");
      expect(out).toContain("STRUCTURE THIS TURN AS SECTIONS + BULLETS");
      expect(out).toContain("**Daily: $X/day for N days**");
      expect(out).toContain("**Benchmarks (what brands like yours see)**");
      expect(out).toContain("**The math**");
    });

    it("includes the intake conversation directives", () => {
      const out = buildIntakeConversationPrompt({});
      expect(out).toContain("[INTAKE CONVERSATION");
      expect(out).toContain("Senior creative strategist");
    });

    it("includes hard rules against re-asking and tool calls", () => {
      const out = buildIntakeConversationPrompt({});
      expect(out).toContain("Never re-ask anything in [USER CONFIRMED]");
      expect(out).toContain("Never call any tool");
    });

    it("instructs the model to vary its entry point across turns", () => {
      const out = buildIntakeConversationPrompt({});
      expect(out).toContain("Vary how you enter the topic");
    });

    it("instructs the model to match length to stakes", () => {
      const out = buildIntakeConversationPrompt({});
      expect(out).toContain("Match length to stakes");
    });

    it("includes today line for date grounding", () => {
      const out = buildIntakeConversationPrompt({});
      expect(out).toMatch(/TODAY:/);
    });

    it("no longer ships voice examples (those become templates)", () => {
      const out = buildIntakeConversationPrompt({});
      // These canonical example phrasings from the prior prompt drove the
      // template feel. They must not return.
      expect(out).not.toContain("Voice examples — shape and length variance");
      expect(out).not.toContain("Got it. Which product first?");
      expect(out).not.toContain("OK, $80/day for two weeks. Audience next.");
    });

    it("no longer ships a banned-openers list", () => {
      const out = buildIntakeConversationPrompt({});
      expect(out).not.toContain("Banned openers");
    });
  });

  describe("[USER CONFIRMED] / [DEFAULTS APPLIED] provenance", () => {
    it("renders 'nothing confirmed yet' when no user inputs are filled", () => {
      const out = buildIntakeConversationPrompt({
        workingDraft: { user_inputs: {} },
      });
      expect(out).toContain("[USER CONFIRMED]");
      expect(out).toContain("nothing confirmed yet");
    });

    it("lists filled non-prefilled fields under USER CONFIRMED", () => {
      const out = buildIntakeConversationPrompt({
        workingDraft: {
          user_inputs: {
            product_id_choice: "abc-123",
            budget_intent: { confirmed_at: "2026-05-19T00:00:00Z", daily_cents: 5000 },
          },
          prefilled_fields: [],
        },
      });
      expect(out).toContain("[USER CONFIRMED");
      expect(out).toContain("Product:");
      expect(out).toContain("Budget:");
      // No DEFAULTS APPLIED block when none are prefilled. The directives
      // section references "[DEFAULTS APPLIED]" by name as context — match
      // the rendered block-header suffix instead, which is unique to the
      // rendered block.
      expect(out).not.toContain("[DEFAULTS APPLIED — quietly prefilled");
    });

    it("routes prefilled fields into [DEFAULTS APPLIED], not [USER CONFIRMED]", () => {
      const out = buildIntakeConversationPrompt({
        workingDraft: {
          user_inputs: {
            geo_intent: { country_code: "US", scope: "national" },
            customer_list_choice: "cold_prospecting",
            product_id_choice: "abc-123",
          },
          prefilled_fields: ["geo_intent", "customer_list_choice"],
        },
      });
      // The rendered DEFAULTS APPLIED block has a unique suffix that the
      // directive mention doesn't.
      expect(out).toContain("[DEFAULTS APPLIED — quietly prefilled");
      expect(out).toContain("do NOT bring up in prose");
      // Split on the rendered block header (with its suffix) — everything
      // before that is the USER CONFIRMED section and the directives.
      const confirmedBlock = out.split("[DEFAULTS APPLIED — quietly prefilled")[0];
      expect(confirmedBlock).toContain("Product:");
      expect(confirmedBlock).not.toMatch(/^ {2}Region:/m);
      expect(confirmedBlock).not.toMatch(/^ {2}Audience:/m);
    });

    it("intake directives explain how provenance blocks should be treated", () => {
      const out = buildIntakeConversationPrompt({});
      expect(out).toContain("HOW PROVENANCE WORKS");
      expect(out).toContain("[USER CONFIRMED] holds values the user actively chose");
      expect(out).toContain("[DEFAULTS APPLIED] holds values prefilled");
    });
  });

  describe("[JUST SUBMITTED] block", () => {
    it("is absent when no justSubmittedField is passed", () => {
      const out = buildIntakeConversationPrompt({});
      expect(out).not.toMatch(/\[JUST SUBMITTED\]\n {2}/);
    });

    it("is present and names the field when passed", () => {
      const out = buildIntakeConversationPrompt({
        workingDraft: { user_inputs: { product_id_choice: "abc-123" } },
        justSubmittedField: "product_id_choice",
      });
      expect(out).toContain("[JUST SUBMITTED]");
      expect(out).toContain("Product:");
      expect(out).toContain("React to this specifically");
    });
  });

  describe("[NEXT TOPIC: Budget] block — data fidelity + casual sourcing", () => {
    it("includes recommended daily, break-even, target, projected, range", () => {
      const out = buildIntakeConversationPrompt({
        nextField: "budget_intent",
        budgetRec: {
          recommended_daily_cents: 260000,
          break_even_cpa_cents: 90000,
          target_cpa_cents: 63000,
          projected_cpa_cents: 36364,
          projected_cpa_range_cents: { low: 18182, high: 36364 },
          aov_cents: 300000,
          margin_pct: 30,
          projected_source: "funnel_estimator_sourced",
          projected_confidence: "low",
        },
        contextSnapshot: { business: { industry: "Fitness & Sports Equipment" } },
      });
      expect(out).toContain("[NEXT TOPIC: Budget]");
      expect(out).toContain("Recommended daily ad spend: $2600/day");
      expect(out).toContain("Break-even cost per customer: $900");
      expect(out).toContain("$3000 average order value × 30% product margin");
      expect(out).toContain("Target cost per customer (with 30% profit buffer): $630");
      expect(out).toContain("Projected cost to acquire a customer at recommended daily: $364");
      expect(out).toContain("Projected cost-per-customer range: $182 to $364");
      expect(out).toContain("Profitable at projection: yes");
      expect(out).toContain("Source for the projection: funnel_estimator_sourced");
      expect(out).toContain("Confidence: low");
    });

    it("hands the model a casual-sourcing phrase grounded in the industry", () => {
      const out = buildIntakeConversationPrompt({
        nextField: "budget_intent",
        budgetRec: {
          recommended_daily_cents: 8000,
          projected_source: "funnel_estimator_sourced",
          projected_confidence: "low",
        },
        contextSnapshot: { business: { industry: "Fitness & Sports Equipment" } },
      });
      expect(out).toContain("How to cite this casually:");
      // Casual phrasing uses the lowercased industry, not the formal
      // benchmark vendor names.
      expect(out).toContain("similar fitness & sports equipment brands on Meta");
    });

    it("casual-sourcing varies by projected_source", () => {
      const calibrated = buildIntakeConversationPrompt({
        nextField: "budget_intent",
        budgetRec: { recommended_daily_cents: 8000, projected_source: "calibrated_past_campaigns" },
      });
      expect(calibrated).toContain("based on your own past campaigns");

      const benchmarks = buildIntakeConversationPrompt({
        nextField: "budget_intent",
        budgetRec: { recommended_daily_cents: 8000, projected_source: "benchmarks_published_cpa" },
        contextSnapshot: { business: { industry: "Plumbing" } },
      });
      expect(benchmarks).toContain("broader plumbing benchmarks on Meta");
    });

    it("flags unprofitable projection clearly", () => {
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

    it("notes AOV fallback when product_price was used", () => {
      const out = buildIntakeConversationPrompt({
        nextField: "budget_intent",
        budgetRec: {
          recommended_daily_cents: 4000,
          aov_source: "product_price",
        },
      });
      expect(out).toContain("AOV fell back to product price");
    });

    it("instructs the LLM to show its work + cite casually + own the uncertainty", () => {
      const out = buildIntakeConversationPrompt({
        nextField: "budget_intent",
        budgetRec: { recommended_daily_cents: 8000 },
      });
      // Math walk-through is structural — every break-even / projected / cushion
      // number lives in its own bullet, each labeled with WHAT KIND of dollar it
      // is (cost per customer, margin per sale) so the founder never has to
      // guess what a figure represents. AOV is spelled out, not abbreviated,
      // so the LLM doesn't drift to "$X/snowboard" per-unit shorthand.
      expect(out).toContain("Break-even cost per customer: $X (= $Y average order value × Z% product margin)");
      expect(out).toContain("Projected cost to acquire a customer: $X");
      expect(out).toContain("Cushion or shortfall: $X in margin per sale");
      // Per-unit anti-pattern: AOV must not be rendered as "$X/<product>".
      expect(out).toContain("Do NOT render AOV as");
      // Casual citation guidance — closing line now (was inline before).
      expect(out).toContain("Cite the source casually in the closing line");
      // Owning uncertainty.
      expect(out).toContain("Confidence matters");
    });

    it("surfaces CPM / CTR / CVR ranges from funnel_estimate when present", () => {
      const out = buildIntakeConversationPrompt({
        nextField: "budget_intent",
        budgetRec: {
          recommended_daily_cents: 200000,
          funnel_estimate: {
            cpm_cents: { low: 3200, high: 5800 },
            ctr_pct: { low: 0.9, high: 1.6 },
            cvr_pct: { low: 1.4, high: 2.4 },
          },
        },
      });
      // Data block — what the LLM sees.
      expect(out).toContain("Funnel ranges (what fed the projection):");
      expect(out).toContain("CPM: $32–$58");
      expect(out).toContain("CTR: 0.90%–1.60%");
      expect(out).toContain("CVR: 1.40%–2.40%");
    });

    it("omits the funnel-ranges block when funnel_estimate is missing or declined", () => {
      const out = buildIntakeConversationPrompt({
        nextField: "budget_intent",
        budgetRec: {
          recommended_daily_cents: 200000,
          // Calibrated-from-history path: no funnel ranges to show.
          funnel_estimate: { declined: true },
        },
      });
      expect(out).not.toContain("Funnel ranges (what fed the projection):");
    });

    it("acknowledges a user-stated budget when present in workingDraft", () => {
      const out = buildIntakeConversationPrompt({
        nextField: "budget_intent",
        workingDraft: {
          user_inputs: {
            budget_intent: { amount_cents: 3000, period: "daily" },
          },
        },
        budgetRec: {
          recommended_daily_cents: 8000,
          break_even_cpa_cents: 15000,
          projected_cpa_cents: 12000,
        },
      });
      expect(out).toContain("User-stated budget");
      expect(out).toContain("THEY ALREADY STATED A BUDGET");
    });

    it("confirmed budget does NOT trigger the stated-budget branch", () => {
      const out = buildIntakeConversationPrompt({
        nextField: "budget_intent",
        workingDraft: {
          user_inputs: {
            budget_intent: { amount_cents: 3000, period: "daily", confirmed_at: "2026-05-19T00:00:00Z" },
          },
        },
        budgetRec: { recommended_daily_cents: 8000 },
      });
      expect(out).not.toContain("User-stated budget");
      expect(out).not.toContain("THEY ALREADY STATED A BUDGET");
    });

    it("no-budgetRec branch falls back to ask-only without quoting numbers", () => {
      const out = buildIntakeConversationPrompt({
        nextField: "budget_intent",
        workingDraft: { user_inputs: {} },
      });
      expect(out).toContain("No recommendation available yet");
      expect(out).not.toContain("Recommended daily:");
    });
  });

  describe("[NEXT TOPIC] block — other fields", () => {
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

    it("product_pricing: teaches AOV conditionally (not hard-gated)", () => {
      const out = buildIntakeConversationPrompt({
        nextField: "product_pricing",
        workingDraft: { user_inputs: { product_id_choice: "p1" } },
        contextSnapshot: {
          business: {
            products: [
              {
                id: "p1",
                name: "Premium Snowboard",
                price_cents: 80000,
                margin_pct: 25,
                product_type: "physical_product",
              },
            ],
          },
        },
      });
      expect(out).toContain("[NEXT TOPIC: Pricing]");
      expect(out).toContain("average basket TOTAL when this product converts");
      expect(out).toContain("NOT the sticker price");
      expect(out).toContain("Bundles");
      expect(out).toContain("cross-sells");
      expect(out).toContain("frequently-bought-together");
      expect(out).toContain("higher AOV directly raises what you can afford to spend per customer");
      // Conditional.
      expect(out).toContain("Skip the teaching when AOV will obviously equal sticker");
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

    it("customer_list_choice: empty-list branch teaches what an audience unlocks", () => {
      const out = buildIntakeConversationPrompt({
        nextField: "customer_list_choice",
        contextSnapshot: { meta: { audiences: [] }, business: {} },
      });
      expect(out).toContain("[NEXT TOPIC: Audience]");
      expect(out).toContain("No custom audiences uploaded yet");
      expect(out).toContain("past-buyer exclusion");
      expect(out).toContain("lookalike seeding");
      expect(out).toContain("retention");
      expect(out).toContain("CSV upload");
    });

    it("customer_list_choice: empty-list branch differentiates Shopify-connected", () => {
      const connectedOut = buildIntakeConversationPrompt({
        nextField: "customer_list_choice",
        contextSnapshot: {
          meta: { audiences: [] },
          business: { shopify_connected: true },
        },
      });
      expect(connectedOut).toContain("Shopify is connected");
      expect(connectedOut).toContain("the connected Shopify list");

      const disconnectedOut = buildIntakeConversationPrompt({
        nextField: "customer_list_choice",
        contextSnapshot: { meta: { audiences: [] }, business: {} },
      });
      expect(disconnectedOut).toContain("connect Shopify if they have one");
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

    it("geo_intent: no-default branch teaches recommend-with-reason", () => {
      const out = buildIntakeConversationPrompt({
        nextField: "geo_intent",
        contextSnapshot: {
          business: {
            industry: "Plumbing",
            location: { country: "US" },
          },
        },
      });
      expect(out).toContain("No saved default geo");
      expect(out).toContain("Industry: Plumbing");
      expect(out).toContain("Local-service trades");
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
      expect(out).not.toMatch(/\[NEXT TOPIC: \w+\]/);
    });

    it("instructs the model to name the business by what it actually knows", () => {
      const out = buildIntakeConversationPrompt({ mode: "plan_start" });
      // The new plan-start directive requires naming brand, industry,
      // catalog size — concrete facts, not vague category labels. This was
      // the "I pulled your brand, Meta, region, audience" leak.
      expect(out).toContain("Name what you actually know about their business");
      expect(out).toContain("Specifics matter");
    });

    it("does NOT include the old 'just name the categories' rule", () => {
      // The prior plan_start prompt told the model "Do not recite specific
      // numbers, names, or values from the card" which made the opener
      // vague. That rule is gone — the new direction is the opposite.
      const out = buildIntakeConversationPrompt({ mode: "plan_start" });
      expect(out).not.toContain("Do not recite specific numbers, names, or values");
    });

    it("tells the LLM the setup card has NO product row when no product is picked", () => {
      // The setup card only includes a product row when user_inputs.product_id_choice
      // is set. Without a product, the row is omitted — the product picker is the
      // FIRST card after Continue. The LLM must NOT tell the user to "set the
      // product in the card below" because there's no such row.
      const out = buildIntakeConversationPrompt({
        mode: "plan_start",
        workingDraft: { user_inputs: {} },
      });
      expect(out).toContain("No product is picked yet");
      expect(out).toContain("does NOT have a product row");
      expect(out).toContain("product picker is the next step AFTER they hit Continue");
      expect(out).toContain("Continue and we'll start with picking the product");
    });

    it("tells the LLM the setup card DOES include a product row when product is locked in", () => {
      const out = buildIntakeConversationPrompt({
        mode: "plan_start",
        workingDraft: { user_inputs: { product_id_choice: "abc-123" } },
      });
      expect(out).toContain("A product is locked into this plan");
      expect(out).toContain("DOES include a product row");
      expect(out).not.toContain("No product is picked yet");
    });

    it("when product is locked in, anchor guidance pivots to the product (NOT catalog stats)", () => {
      const out = buildIntakeConversationPrompt({
        mode: "plan_start",
        workingDraft: { user_inputs: { product_id_choice: "p1" } },
        contextSnapshot: {
          business: {
            brand_name: "Blot Shop",
            industry: "Fitness & Sports Equipment",
            products: [
              { id: "p1", name: "Complete Snowboard", aov_cents: 300000, margin_pct: 30 },
              // 16 other products that the LLM should NOT bring up.
              ...Array.from({ length: 16 }, (_, i) => ({ id: `p${i + 2}`, name: `Other ${i}` })),
            ],
          },
        },
      });
      expect(out).toContain("Lead with THAT product");
      expect(out).toContain("DO NOT mention catalog size");
    });

    it("when no product is locked in, anchor guidance allows mentioning catalog size", () => {
      const out = buildIntakeConversationPrompt({
        mode: "plan_start",
        workingDraft: { user_inputs: {} },
        contextSnapshot: {
          business: {
            brand_name: "Blot Shop",
            industry: "Fitness & Sports Equipment",
            products: Array.from({ length: 17 }, (_, i) => ({ id: `p${i}`, name: `P${i}` })),
          },
        },
      });
      expect(out).toContain("No product is anchoring this plan yet");
      expect(out).toContain("catalog size");
    });
  });

  describe("[PRODUCT IN FOCUS] block", () => {
    it("is absent when no product is locked in", () => {
      const out = buildIntakeConversationPrompt({
        workingDraft: { user_inputs: {} },
        contextSnapshot: { business: { products: [{ id: "p1", name: "Snowboard" }] } },
      });
      expect(out).not.toMatch(/\[PRODUCT IN FOCUS\]\n {2}/);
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
      expect(out).not.toMatch(/\[PRODUCT IN FOCUS\]\n {2}/);
    });
  });

  describe("[BUSINESS CONTEXT] block", () => {
    it("is absent when no context snapshot", () => {
      const out = buildIntakeConversationPrompt({});
      expect(out).not.toMatch(/\[BUSINESS CONTEXT\]\n {2}/);
    });

    it("renders brand + industry + country when present", () => {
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

    it("surfaces brand kit completeness so plan_start can name it specifically", () => {
      const out = buildIntakeConversationPrompt({
        contextSnapshot: {
          business: {
            brand_name: "Acme",
            brand: { has_logo: true, has_voice: true, has_audience: false },
          },
        },
      });
      expect(out).toContain("Brand kit: logo, voice on file");
    });

    it("suppresses catalog size and default margin when a product is locked in", () => {
      // The fix lives in the data layer: when a product is in focus, the
      // catalog size is irrelevant detail. The opener should not be
      // tempted to say "17 products in the catalog" alongside a single
      // chosen product. Default margin gets suppressed too — the product's
      // own margin (in [PRODUCT IN FOCUS]) takes precedence.
      const out = buildIntakeConversationPrompt({
        workingDraft: { user_inputs: { product_id_choice: "p1" } },
        contextSnapshot: {
          business: {
            brand_name: "Blot Shop",
            industry: "Fitness & Sports Equipment",
            profit_margin_percent: 30,
            products: [
              { id: "p1", name: "Complete Snowboard", aov_cents: 300000, margin_pct: 30 },
              { id: "p2", name: "Wax Kit" },
              { id: "p3", name: "Helmet" },
            ],
          },
        },
      });
      // Brand and industry stay — they're scope-relevant regardless.
      expect(out).toContain("Brand: Blot Shop");
      expect(out).toContain("Industry: Fitness & Sports Equipment");
      // Catalog size and default margin are suppressed.
      expect(out).not.toMatch(/^ {2}Catalog size:/m);
      expect(out).not.toMatch(/^ {2}Default margin:/m);
    });

    it("includes catalog size and default margin when no product is locked in", () => {
      const out = buildIntakeConversationPrompt({
        workingDraft: { user_inputs: {} },
        contextSnapshot: {
          business: {
            brand_name: "Blot Shop",
            profit_margin_percent: 30,
            products: [{ id: "p1" }, { id: "p2" }, { id: "p3" }],
          },
        },
      });
      expect(out).toContain("Catalog size: 3 product(s)");
      expect(out).toContain("Default margin: 30%");
    });
  });
});
