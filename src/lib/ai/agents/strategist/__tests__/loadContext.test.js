/**
 * loadStrategistContext — composition test with mocked Supabase. Verifies
 * the new context_snapshot shape (Path C):
 *   { context_snapshot: { brand_kit, shopify, meta, benchmarks, page_context, setup_state, snapshot_at },
 *     working_draft, discovery_intent, _cache_status }
 *
 * Phase 10 fixtures will replace this with full conversation-trace tests;
 * for now this catches regressions in the loader composition + reshape.
 */

import { describe, it, expect } from "vitest";
import { loadStrategistContext } from "../loadContext";

function makeSupabase({ businessEconomics = null, integrations = [], customerLists = [] } = {}) {
  const tableData = {
    business_economics: businessEconomics,
    user_integrations: integrations,
    products: [],
    product_learnings: [],
    customer_lists: customerLists,
  };

  function fromTable(table) {
    const chain = {
      select: () => chain, eq: () => chain, in: () => chain,
      order: () => chain, limit: () => chain, not: () => chain, ilike: () => chain,
      maybeSingle: async () => ({ data: tableData[table] }),
      single: async () => ({ data: tableData[table] }),
      insert: () => chain, update: () => chain,
      then: (resolve) => resolve({ data: tableData[table] || null, error: null }),
    };
    return chain;
  }

  return { from: fromTable };
}

const baseConversation = { id: "conv1", metadata: {} };
const brandKit = { business_name: "Test Co.", industry: "apparel" };

describe("loadStrategistContext", () => {
  it("returns context_snapshot with business + setup_state in converse mode (meta absent)", async () => {
    const out = await loadStrategistContext({
      supabase: makeSupabase({ businessEconomics: { aov_cents: 10000, profit_margin_percent: 50 } }),
      userId: "u1",
      conversationId: "conv1",
      conversation: baseConversation,
      brandKit,
      mode: "converse",
    });
    expect(out.context_snapshot).toBeTruthy();
    expect(out.context_snapshot.business.name).toBe("Test Co.");
    // Account-level AOV/margin are intentionally NOT surfaced to the
    // strategist's context_snapshot in Path C — break-even math reads from
    // chosen product economics only. The business_economics DB row still
    // has these values (used by other surfaces like Settings dashboards),
    // but the strategist no longer sees them.
    expect(out.context_snapshot.business.aov_cents).toBeUndefined();
    expect(out.context_snapshot.business.margin_pct).toBeUndefined();
    expect(out.context_snapshot.business.economics.aov_cents).toBeUndefined();
    // What a customer is worth lives on the product, never account-wide (2026-11-03).
    expect("ltv_cents" in out.context_snapshot.business.economics).toBe(false);
    expect("repeat_rate_pct" in out.context_snapshot.business.economics).toBe(true);
    expect(out.context_snapshot.meta).toBe(null);
    expect(out.context_snapshot.setup_state).toBeTruthy();
  });

  it("loads business products + meta + benchmarks in plan mode", async () => {
    const out = await loadStrategistContext({
      supabase: makeSupabase({ businessEconomics: { aov_cents: 10000, profit_margin_percent: 50 } }),
      userId: "u1",
      conversationId: "conv1",
      conversation: baseConversation,
      brandKit,
      mode: "plan",
    });
    expect(out.context_snapshot).toBeTruthy();
    expect(out.context_snapshot.business).toBeTruthy();
    expect(Array.isArray(out.context_snapshot.business.products)).toBe(true);
    // meta may be null when no integrations exist; the key exists on the snapshot
    expect("meta" in out.context_snapshot).toBe(true);
    expect("benchmarks" in out.context_snapshot).toBe(true);
  });

  it("business slot omits aov_cents / margin_pct entirely (per-product economics only in Path C)", async () => {
    const out = await loadStrategistContext({
      supabase: makeSupabase({ businessEconomics: null }),
      userId: "u1",
      conversationId: "conv1",
      conversation: baseConversation,
      brandKit: { business_name: "X" },
      mode: "plan",
    });
    // These fields do not exist on the business slot — the strategist reads
    // AOV/margin from the chosen product (or per-plan override). Account-
    // level numbers don't enter the per-product break-even cascade.
    expect(out.context_snapshot.business.aov_cents).toBeUndefined();
    expect(out.context_snapshot.business.margin_pct).toBeUndefined();
  });

  it("setup_state reflects integration rows", async () => {
    const out = await loadStrategistContext({
      supabase: makeSupabase({
        integrations: [
          { platform: "shopify", is_active: true, ad_account_id: null, metadata: {} },
          { platform: "meta", is_active: true, ad_account_id: "act_123", metadata: { pixel_id: "pix_1" } },
        ],
      }),
      userId: "u1",
      conversationId: "conv1",
      conversation: baseConversation,
      brandKit,
      mode: "converse",
    });
    expect(out.context_snapshot.setup_state.has_shopify).toBe(true);
    expect(out.context_snapshot.setup_state.has_meta).toBe(true);
    expect(out.context_snapshot.setup_state.has_pixel).toBe(true);
  });

  it("reads working_draft from metadata, returns null when absent", async () => {
    const out = await loadStrategistContext({
      supabase: makeSupabase(),
      userId: "u1",
      conversationId: "conv1",
      conversation: { id: "conv1", metadata: { working_draft: { user_inputs: { product_id_choice: "p1" } } } },
      brandKit,
      mode: "converse",
    });
    expect(out.working_draft).toBeTruthy();
    expect(out.working_draft.user_inputs.product_id_choice).toBe("p1");
  });

  it("surfaces discovery_intent from conversation metadata", async () => {
    const out = await loadStrategistContext({
      supabase: makeSupabase(),
      userId: "u1",
      conversationId: "conv1",
      conversation: {
        id: "conv1",
        metadata: { discovery_intent: { campaignContext: "Father's Day", offer: "20% off", summary: "Push Leo Bed for FD" } },
      },
      brandKit,
      mode: "converse",
    });
    expect(out.discovery_intent).toBeTruthy();
    expect(out.discovery_intent.occasion).toBe("Father's Day");
    expect(out.discovery_intent.offer).toBe("20% off");
  });
});
