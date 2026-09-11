import { describe, it, expect } from "vitest";
import { tagCampaignsToProduct, inferredCampaignIds } from "../tagCampaignProduct";

/**
 * A Supabase double that records the filters the update was built with, because the
 * filters ARE the behaviour here — `.is("product_id", null)` is the only thing
 * standing between an inferred agreement and overwriting somebody's explicit answer.
 */
function sb({ rows = [], error = null } = {}) {
  const calls = { update: null, eq: {}, in: null, is: null };
  const api = {
    from: () => api,
    update(patch) { calls.update = patch; return api; },
    eq(col, val) { calls.eq[col] = val; return api; },
    in(col, vals) { calls.in = { col, vals }; return api; },
    is(col, val) { calls.is = { col, val }; return api; },
    select: () => Promise.resolve({ data: rows, error }),
  };
  return { api, calls };
}

describe("tagCampaignsToProduct", () => {
  it("links the campaigns and reports what it actually wrote", async () => {
    const { api, calls } = sb({ rows: [{ meta_campaign_id: "c1", name: "Summer Leads" }] });
    const out = await tagCampaignsToProduct({
      supabase: api, userId: "u1", productId: "p1", metaCampaignIds: ["c1"],
    });
    expect(out.tagged).toEqual(["c1"]);
    expect(out.names).toEqual(["Summer Leads"]);
    expect(calls.update).toEqual({ product_id: "p1" });
    expect(calls.eq.user_id).toBe("u1");
    expect(calls.in).toEqual({ col: "meta_campaign_id", vals: ["c1"] });
  });

  /**
   * ⚠️ THE GUARD THAT MAKES THIS SAFE TO CALL ON AGREEMENT. An existing tag is
   * somebody's explicit answer — from the Link a product modal, or from a campaign
   * Blot built. Quietly re-pointing it would corrupt every future read of that
   * campaign, invisibly.
   */
  it("only ever touches rows that have no tag yet", async () => {
    const { api, calls } = sb();
    await tagCampaignsToProduct({ supabase: api, userId: "u1", productId: "p1", metaCampaignIds: ["c1"] });
    expect(calls.is).toEqual({ col: "product_id", val: null });
  });

  it("reports nothing when every row was already tagged", async () => {
    const { api } = sb({ rows: [] });
    const out = await tagCampaignsToProduct({
      supabase: api, userId: "u1", productId: "p1", metaCampaignIds: ["c1"],
    });
    expect(out.tagged).toEqual([]);
  });

  it("de-duplicates ids so one campaign is not written twice", async () => {
    const { api, calls } = sb();
    await tagCampaignsToProduct({
      supabase: api, userId: "u1", productId: "p1", metaCampaignIds: ["c1", "c1", "c2"],
    });
    expect(calls.in.vals).toEqual(["c1", "c2"]);
  });

  it("does nothing at all without a product, a user, or an id", async () => {
    const { api, calls } = sb();
    expect(await tagCampaignsToProduct({ supabase: api, userId: "u1", metaCampaignIds: ["c1"] }))
      .toEqual({ tagged: [], names: [] });
    expect(await tagCampaignsToProduct({ supabase: api, userId: "u1", productId: "p1", metaCampaignIds: [] }))
      .toEqual({ tagged: [], names: [] });
    expect(await tagCampaignsToProduct({ supabase: api, userId: "u1", productId: "p1", metaCampaignIds: [null, ""] }))
      .toEqual({ tagged: [], names: [] });
    expect(calls.update).toBeNull();
  });

  /** A tag is a convenience. Failing to write one must never cost a turn. */
  it("swallows a write error rather than failing the turn", async () => {
    const { api } = sb({ error: { message: "permission denied" } });
    expect(await tagCampaignsToProduct({
      supabase: api, userId: "u1", productId: "p1", metaCampaignIds: ["c1"],
    })).toEqual({ tagged: [], names: [] });
  });

  it("swallows a thrown client rather than failing the turn", async () => {
    const thrower = { from() { throw new Error("network"); } };
    expect(await tagCampaignsToProduct({
      supabase: thrower, userId: "u1", productId: "p1", metaCampaignIds: ["c1"],
    })).toEqual({ tagged: [], names: [] });
  });
});

describe("inferredCampaignIds", () => {
  /**
   * ⚠️ USED, NOT MERELY FOUND. A campaign that was set aside was never spoken as this
   * product's, so agreement to the read says nothing about it — and tagging it would
   * turn a rejection into a record.
   */
  it("takes only the campaigns that were used and only guessed at", () => {
    expect(inferredCampaignIds({
      used: [
        { campaign_id: "c_guess", product_match: "inferred" },
        { campaign_id: "c_known", product_match: "confirmed" },
        { campaign_id: null, product_match: "inferred" },
      ],
      set_aside: [{ campaign_id: "c_dropped", product_match: "inferred" }],
    })).toEqual(["c_guess"]);
  });

  it("says nothing when there is no past performance at all", () => {
    expect(inferredCampaignIds(null)).toEqual([]);
    expect(inferredCampaignIds({})).toEqual([]);
  });
});
