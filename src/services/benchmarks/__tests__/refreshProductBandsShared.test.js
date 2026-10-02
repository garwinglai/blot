import { describe, it, expect, vi } from "vitest";
import { refreshProductBands } from "../refreshProductBands";

/** A client whose product read resolves on the next tick and finds nothing, counted. */
function client() {
  const reads = { products: 0 };
  const chain = (table) => {
    const q = {
      select: () => q, eq: () => q, not: () => q, update: () => q,
      maybeSingle: async () => { if (table === "products") reads.products += 1; await new Promise((r) => setTimeout(r, 5)); return { data: null, error: null }; },
    };
    return q;
  };
  return { supabase: { from: vi.fn(chain) }, reads };
}

describe("refreshProductBands shared runs", () => {
  it("joins a run already going for the same product", async () => {
    const { supabase, reads } = client();
    const [a, b] = await Promise.all([
      refreshProductBands({ supabase, productId: "p1", bust: false }),
      refreshProductBands({ supabase, productId: "p1", bust: false }),
    ]);
    expect(reads.products).toBe(1);
    expect(a).toBe(b);
  });

  it("checks again after joining a run that skipped the bust, so the caller that wants it still gets it", async () => {
    const { supabase, reads } = client();
    await Promise.all([
      refreshProductBands({ supabase, productId: "p2", bust: false }),
      refreshProductBands({ supabase, productId: "p2" }),
    ]);
    expect(reads.products).toBe(2);
  });

  it("always runs a forced refresh on its own", async () => {
    const { supabase, reads } = client();
    await Promise.all([
      refreshProductBands({ supabase, productId: "p3", bust: false }),
      refreshProductBands({ supabase, productId: "p3", force: true }),
    ]);
    expect(reads.products).toBe(2);
  });
});
