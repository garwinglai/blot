/**
 * Pure state-helper tests. These are the safety net under the entire
 * intake flow — if these break, the unified agent will misbehave.
 */

import { describe, it, expect } from "vitest";
import {
  advanceWorkingDraft,
  resetDetourCount,
  incrementDetourCount,
  nextRequiredField,
  nextIntakeCard,
  isIntakeComplete,
  missingRequiredFields,
  cardForNextField,
  cardForNextIntakeCard,
  composePrefilled,
} from "../stateHelpers";

describe("advanceWorkingDraft", () => {
  it("creates a new draft when given null", () => {
    const out = advanceWorkingDraft(null, { budget_intent: { confirmed_at: "x" } });
    expect(out.user_inputs.budget_intent).toEqual({ confirmed_at: "x" });
    expect(out.history).toHaveLength(1);
    expect(out.history[0].fields).toEqual(["budget_intent"]);
  });

  it("merges fields into user_inputs without dropping existing fields", () => {
    const draft = advanceWorkingDraft(null, { budget_intent: { confirmed_at: "x" } });
    const out = advanceWorkingDraft(draft, { customer_list_choice: "cold_prospecting" });
    expect(out.user_inputs.budget_intent).toEqual({ confirmed_at: "x" });
    expect(out.user_inputs.customer_list_choice).toBe("cold_prospecting");
  });

  it("splits top-level keys (title) from field keys (user_inputs)", () => {
    const out = advanceWorkingDraft(null, {
      title: "Spring Sale",
      budget_intent: { confirmed_at: "x" },
    });
    expect(out.title).toBe("Spring Sale");
    expect(out.user_inputs.budget_intent).toEqual({ confirmed_at: "x" });
    expect(out.user_inputs.title).toBeUndefined();
  });

  it("does not mutate the input draft", () => {
    const draft = advanceWorkingDraft(null, { budget_intent: { confirmed_at: "x" } });
    const before = JSON.stringify(draft);
    advanceWorkingDraft(draft, { customer_list_choice: "cold_prospecting" });
    expect(JSON.stringify(draft)).toBe(before);
  });

  it("caps history at 50 entries", () => {
    let draft = null;
    for (let i = 0; i < 60; i++) {
      draft = advanceWorkingDraft(draft, { budget_intent: { confirmed_at: `t${i}` } });
    }
    expect(draft.history).toHaveLength(50);
  });

  it("records last_intake_card when provided", () => {
    const out = advanceWorkingDraft(null, { budget_intent: { confirmed_at: "x" } }, { lastIntakeCard: "budget_schedule" });
    expect(out.last_intake_card).toBe("budget_schedule");
  });
});

describe("detour count", () => {
  it("increments and resets", () => {
    const a = advanceWorkingDraft(null, {});
    const b = incrementDetourCount(a);
    const c = incrementDetourCount(b);
    expect(c.detour_count).toBe(2);
    const d = resetDetourCount(c);
    expect(d.detour_count).toBe(0);
  });

  it("handles null safely", () => {
    expect(incrementDetourCount(null)).toBe(null);
    expect(resetDetourCount(null)).toBe(null);
  });
});

describe("nextRequiredField", () => {
  it("returns first required field when draft is empty", () => {
    expect(nextRequiredField(null)).toBe("product_id_choice");
    expect(nextRequiredField({})).toBe("product_id_choice");
  });

  it("walks through required fields in order (product → audience → geo → budget)", () => {
    // Order encodes that budget projection depends on geo + audience being
    // known, so budget surfaces last among required fields.
    let draft = advanceWorkingDraft(null, { product_id_choice: { id: "p1" } });
    expect(nextRequiredField(draft)).toBe("customer_list_choice");
    draft = advanceWorkingDraft(draft, { customer_list_choice: "cold_prospecting" });
    expect(nextRequiredField(draft)).toBe("geo_intent");
    draft = advanceWorkingDraft(draft, { geo_intent: { country_code: "US" } });
    expect(nextRequiredField(draft)).toBe("budget_intent");
    draft = advanceWorkingDraft(draft, { budget_intent: { confirmed_at: "x" } });
    expect(nextRequiredField(draft)).toBe(null);
  });

  it("budget_intent without confirmed_at is treated as unset", () => {
    // Staged budget — card surfaced but user hasn't submitted yet. With the
    // reordered fields, budget is the last gap so we satisfy the others first.
    const draft = advanceWorkingDraft(null, {
      product_id_choice: "p1",
      customer_list_choice: "cold_prospecting",
      geo_intent: { country_code: "US" },
      budget_intent: { staged_at: "x" },
    });
    expect(nextRequiredField(draft)).toBe("budget_intent");
  });
});

describe("isIntakeComplete + missingRequiredFields", () => {
  it("is false when any required field is missing", () => {
    expect(isIntakeComplete(null)).toBe(false);
    const draft = advanceWorkingDraft(null, {
      product_id_choice: "p1",
      budget_intent: { confirmed_at: "x" },
    });
    expect(isIntakeComplete(draft)).toBe(false);
    // Missing fields returned in INTAKE_FIELDS declaration order.
    expect(missingRequiredFields(draft)).toEqual(["customer_list_choice", "geo_intent"]);
  });

  it("is true once all required fields are set", () => {
    const draft = advanceWorkingDraft(null, {
      product_id_choice: "p1",
      budget_intent: { confirmed_at: "x" },
      customer_list_choice: "cold_prospecting",
      geo_intent: { country_code: "US" },
    });
    expect(isIntakeComplete(draft)).toBe(true);
    expect(missingRequiredFields(draft)).toEqual([]);
  });
});

describe("cardForNextField", () => {
  it("maps the next required field to its intake card name", () => {
    expect(cardForNextField(null)).toBe("product_pick");
    // After product, audience is next per the reordered INTAKE_FIELDS.
    const draft = advanceWorkingDraft(null, { product_id_choice: "p1" });
    expect(cardForNextField(draft)).toBe("customer_list");
  });

  it("returns null when intake is complete", () => {
    const draft = advanceWorkingDraft(null, {
      product_id_choice: "p1",
      budget_intent: { confirmed_at: "x" },
      customer_list_choice: "cold_prospecting",
      geo_intent: { country_code: "US" },
    });
    expect(cardForNextField(draft)).toBe(null);
  });
});

describe("composePrefilled", () => {
  it("prefills product_id_choice from a single @-mention", () => {
    const out = composePrefilled(null, {
      mentions: { products: [{ id: "p1", title: "Hoodie" }] },
    });
    expect(out.user_inputs.product_id_choice).toBe("p1");
  });

  it("does NOT prefill when multiple products are mentioned", () => {
    const out = composePrefilled(null, {
      mentions: { products: [{ id: "p1" }, { id: "p2" }] },
    });
    expect(out?.user_inputs?.product_id_choice).toBeUndefined();
  });

  it("does NOT prefill geo or pixel (deferred — shape verification needed)", () => {
    const out = composePrefilled(null, {
      brandKit: { shop_country: "US" },
      metaIntegration: { metadata: { pixel_id: "abc-123" } },
    });
    expect(out?.user_inputs?.geo_intent).toBeUndefined();
    expect(out?.user_inputs?.pixel_id_choice).toBeUndefined();
  });

  it("does not overwrite an existing user-supplied product", () => {
    const draft = advanceWorkingDraft(null, { product_id_choice: "user-picked" });
    const out = composePrefilled(draft, {
      mentions: { products: [{ id: "different", title: "Other" }] },
    });
    expect(out.user_inputs.product_id_choice).toBe("user-picked");
  });

  it("returns existing draft when no prefills apply", () => {
    const draft = advanceWorkingDraft(null, { product_id_choice: "p1" });
    const out = composePrefilled(draft, {});
    expect(out.user_inputs.product_id_choice).toBe("p1");
  });

  describe("auto-ack pricing on mention prefill", () => {
    // Mirrors snapshotProductEconomicsComplete: aov_cents, price_cents,
    // margin_pct, landing_page_url, product_type all present and valid.
    const completeProduct = {
      id: "p1",
      aov_cents: 5000,
      price_cents: 5000,
      margin_pct: 40,
      landing_page_url: "https://example.com/p",
      product_type: "physical_product",
    };

    it("stamps aov_acked_for_product into user_inputs (not top level) when product is complete on snapshot", () => {
      const out = composePrefilled(null, {
        mentions: { products: [{ id: "p1", title: "Hoodie" }] },
        contextSnapshot: { business: { products: [completeProduct] } },
      });
      // The pill reads user_inputs.aov_acked_for_product. A prior bug routed
      // the stamp to the top level via advanceWorkingDraft's ALL_FIELDS split.
      expect(out.user_inputs.aov_acked_for_product?.p1).toBeTruthy();
      expect(out.aov_acked_for_product).toBeUndefined();
    });

    it("does NOT stamp the ack when product is missing AOV", () => {
      const incomplete = { ...completeProduct, aov_cents: null };
      const out = composePrefilled(null, {
        mentions: { products: [{ id: "p1", title: "Hoodie" }] },
        contextSnapshot: { business: { products: [incomplete] } },
      });
      expect(out.user_inputs.aov_acked_for_product).toBeUndefined();
    });

    it("does NOT stamp the ack when contextSnapshot is missing", () => {
      const out = composePrefilled(null, {
        mentions: { products: [{ id: "p1", title: "Hoodie" }] },
      });
      expect(out.user_inputs.aov_acked_for_product).toBeUndefined();
    });

    it("preserves an existing ack map and merges the new entry", () => {
      const prior = advanceWorkingDraft(null, {});
      prior.user_inputs.aov_acked_for_product = { p_other: "earlier" };
      const out = composePrefilled(prior, {
        mentions: { products: [{ id: "p1", title: "Hoodie" }] },
        contextSnapshot: { business: { products: [completeProduct] } },
      });
      expect(out.user_inputs.aov_acked_for_product.p_other).toBe("earlier");
      expect(out.user_inputs.aov_acked_for_product.p1).toBeTruthy();
    });
  });
});

describe("nextIntakeCard (economics gate)", () => {
  // A "fully-spec'd" product the gate considers complete: every required
  // economics field present and valid. Used as the baseline so tests can
  // strip out one field at a time to verify each gap closes the gate.
  const completeProduct = {
    id: "p1",
    name: "Snowboard",
    aov_cents: 90000,
    price_cents: 80000,
    margin_pct: 25,
    landing_page_url: "https://example.com/snowboard",
    product_type: "physical_product",
  };
  const completeSnapshot = { business: { products: [completeProduct] } };

  it("falls through to nextRequiredField when no contextSnapshot is provided", () => {
    // Without ctx, the gate is silent — same as legacy nextRequiredField.
    const draft = advanceWorkingDraft(null, { product_id_choice: "p1" });
    expect(nextIntakeCard(draft)).toBe(nextRequiredField(draft));
  });

  it("falls through when economics are complete", () => {
    const draft = advanceWorkingDraft(null, { product_id_choice: "p1" });
    expect(nextIntakeCard(draft, completeSnapshot)).toBe(nextRequiredField(draft));
  });

  it("returns 'product_id_choice' when product not yet picked", () => {
    expect(nextIntakeCard(null, completeSnapshot)).toBe("product_id_choice");
    expect(nextIntakeCard({}, completeSnapshot)).toBe("product_id_choice");
  });

  it("returns 'product_pricing' when AOV missing on chosen product", () => {
    const draft = advanceWorkingDraft(null, { product_id_choice: "p1" });
    const snapshot = {
      business: { products: [{ ...completeProduct, aov_cents: null }] },
    };
    expect(nextIntakeCard(draft, snapshot)).toBe("product_pricing");
  });

  it("returns 'product_pricing' when margin missing", () => {
    const draft = advanceWorkingDraft(null, { product_id_choice: "p1" });
    const snapshot = {
      business: { products: [{ ...completeProduct, margin_pct: null }] },
    };
    expect(nextIntakeCard(draft, snapshot)).toBe("product_pricing");
  });

  it("returns 'product_pricing' when landing_page_url missing", () => {
    const draft = advanceWorkingDraft(null, { product_id_choice: "p1" });
    const snapshot = {
      business: { products: [{ ...completeProduct, landing_page_url: null }] },
    };
    expect(nextIntakeCard(draft, snapshot)).toBe("product_pricing");
  });

  it("returns 'product_pricing' when product_type is invalid", () => {
    const draft = advanceWorkingDraft(null, { product_id_choice: "p1" });
    const snapshot = {
      business: { products: [{ ...completeProduct, product_type: "unknown" }] },
    };
    expect(nextIntakeCard(draft, snapshot)).toBe("product_pricing");
  });

  it("respects user override for AOV (skips pricing card if override set)", () => {
    // A per-plan override is enough to satisfy the gate even when the
    // products row itself doesn't have AOV stored. Constructed directly
    // because aov_override_cents lives on user_inputs but isn't in
    // INTAKE_FIELDS — production writes go through patchWorkingDraft
    // (spreads all keys), not advanceWorkingDraft (filters by ALL_FIELDS).
    const draft = {
      user_inputs: {
        product_id_choice: "p1",
        aov_override_cents: 50000,
      },
    };
    const snapshot = {
      business: { products: [{ ...completeProduct, aov_cents: null }] },
    };
    // Override fills AOV; other four fields still satisfied → falls through.
    expect(nextIntakeCard(draft, snapshot)).toBe(nextRequiredField(draft));
  });

  it("respects aov_acked_for_product map (closes gate after blank-AOV ack)", () => {
    // Per-conversation per-product ack stamped by handleProductPricing on
    // every submit. A blank-AOV submit closes the gate so we don't re-surface.
    const draft = {
      user_inputs: {
        product_id_choice: "p1",
        aov_acked_for_product: { p1: "2026-05-19T00:00:00Z" },
      },
    };
    const snapshot = {
      business: { products: [{ ...completeProduct, aov_cents: null }] },
    };
    expect(nextIntakeCard(draft, snapshot)).toBe(nextRequiredField(draft));
  });

  it("ack for ONE product does not satisfy gate for a DIFFERENT product", () => {
    const draft = {
      user_inputs: {
        product_id_choice: "p2",
        aov_acked_for_product: { p1: "2026-05-19T00:00:00Z" },
      },
    };
    const snapshot = {
      business: {
        products: [
          completeProduct,
          { ...completeProduct, id: "p2", aov_cents: null },
        ],
      },
    };
    expect(nextIntakeCard(draft, snapshot)).toBe("product_pricing");
  });
});

describe("cardForNextIntakeCard", () => {
  const completeProduct = {
    id: "p1",
    aov_cents: 90000,
    price_cents: 80000,
    margin_pct: 25,
    landing_page_url: "https://example.com",
    product_type: "physical_product",
  };

  it("maps the virtual 'product_pricing' field to the 'product_pricing' card", () => {
    const draft = advanceWorkingDraft(null, { product_id_choice: "p1" });
    const snapshot = {
      business: { products: [{ ...completeProduct, aov_cents: null }] },
    };
    expect(cardForNextIntakeCard(draft, snapshot)).toBe("product_pricing");
  });

  it("matches cardForNextField when economics gate doesn't fire", () => {
    const draft = advanceWorkingDraft(null, { product_id_choice: "p1" });
    const snapshot = { business: { products: [completeProduct] } };
    expect(cardForNextIntakeCard(draft, snapshot)).toBe(cardForNextField(draft));
  });

  it("returns null when intake is complete (all required + economics)", () => {
    const draft = advanceWorkingDraft(null, {
      product_id_choice: "p1",
      budget_intent: { confirmed_at: "x" },
      customer_list_choice: "cold_prospecting",
      geo_intent: { country_code: "US" },
    });
    const snapshot = { business: { products: [completeProduct] } };
    expect(cardForNextIntakeCard(draft, snapshot)).toBe(null);
  });
});

describe("isIntakeComplete with contextSnapshot", () => {
  const completeProduct = {
    id: "p1",
    aov_cents: 90000,
    price_cents: 80000,
    margin_pct: 25,
    landing_page_url: "https://example.com",
    product_type: "physical_product",
  };

  it("is false when economics are incomplete even though required fields are filled", () => {
    const draft = advanceWorkingDraft(null, {
      product_id_choice: "p1",
      budget_intent: { confirmed_at: "x" },
      customer_list_choice: "cold_prospecting",
      geo_intent: { country_code: "US" },
    });
    const snapshot = {
      business: { products: [{ ...completeProduct, margin_pct: null }] },
    };
    expect(isIntakeComplete(draft, snapshot)).toBe(false);
  });

  it("is true when both required fields and economics are complete", () => {
    const draft = advanceWorkingDraft(null, {
      product_id_choice: "p1",
      budget_intent: { confirmed_at: "x" },
      customer_list_choice: "cold_prospecting",
      geo_intent: { country_code: "US" },
    });
    const snapshot = { business: { products: [completeProduct] } };
    expect(isIntakeComplete(draft, snapshot)).toBe(true);
  });

  it("legacy single-arg signature still works (skips economics gate)", () => {
    const draft = advanceWorkingDraft(null, {
      product_id_choice: "p1",
      budget_intent: { confirmed_at: "x" },
      customer_list_choice: "cold_prospecting",
      geo_intent: { country_code: "US" },
    });
    // No contextSnapshot — economics can't be checked, so completeness is
    // determined purely by REQUIRED_FIELDS being filled.
    expect(isIntakeComplete(draft)).toBe(true);
  });
});
