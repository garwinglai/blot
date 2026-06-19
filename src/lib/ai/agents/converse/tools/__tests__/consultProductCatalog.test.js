import { describe, it, expect } from "vitest";
import { createConsultProductCatalogTool } from "../consultProductCatalog";

const PRODUCT_ID = "33333333-3333-3333-3333-333333333333";
const USER_ID = "44444444-4444-4444-4444-444444444444";

// Minimal thenable query-builder mock. Each from() call returns a fresh builder
// that is both chainable and awaitable; `then` resolves by table + head flag so
// the tool's products-count, products-data, and assets-presence queries each get
// the right shape.
function makeSupabase({ productRows, assetRows, count }) {
  return {
    from(table) {
      const b = {
        _table: table,
        _head: false,
        select(_cols, opts) { if (opts?.head) this._head = true; return this; },
        eq() { return this; },
        ilike() { return this; },
        order() { return this; },
        in() { return this; },
        limit() { return this; },
        then(resolve) {
          if (this._table === "products" && this._head) return resolve({ count });
          if (this._table === "products") return resolve({ data: productRows, error: null });
          if (this._table === "assets") return resolve({ data: assetRows });
          return resolve({ data: null, error: null });
        },
      };
      return b;
    },
  };
}

const baseRow = {
  id: PRODUCT_ID,
  title: "Ellie Pad",
  product_type: "physical_product",
  price_cents: 3495,
  aov_cents: 3495,
  margin_percent: 80,
  units_sold_30d: 0,
};

describe("consult_product_catalog — product image presence", () => {
  it("reports has_image=true when the product has an asset, no needs flag", async () => {
    const supabase = makeSupabase({
      productRows: [baseRow],
      assetRows: [{ product_id: PRODUCT_ID }],
      count: 1,
    });
    const tool = createConsultProductCatalogTool({ supabase, userId: USER_ID });
    const res = JSON.parse(await tool.execute({ product_id: PRODUCT_ID }));
    expect(res.products[0].has_image).toBe(true);
    expect(res.needs_product_image).toBeUndefined();
  });

  it("reports has_image=false and needs_product_image when no asset exists", async () => {
    const supabase = makeSupabase({
      productRows: [baseRow],
      assetRows: [],
      count: 1,
    });
    const tool = createConsultProductCatalogTool({ supabase, userId: USER_ID });
    const res = JSON.parse(await tool.execute({ product_id: PRODUCT_ID }));
    expect(res.products[0].has_image).toBe(false);
    expect(res.needs_product_image).toBe(true);
  });
});
