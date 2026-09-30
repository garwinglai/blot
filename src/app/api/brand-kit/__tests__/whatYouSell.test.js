/**
 * The brand kit's "What you sell" tab edits `tagline` and `value_props`, and the
 * retired buyer fields no longer travel either way. These go through the real
 * route with a stubbed database, so the whitelist and the clamp are both tested.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const state = { brandingUpdate: null, brandingRow: {} };

function query(table) {
  const q = {
    select: () => q, eq: () => q, order: () => q, limit: () => q,
    update: (row) => {
      if (table === "branding") state.brandingUpdate = row;
      return { eq: async () => ({ error: null }) };
    },
    maybeSingle: async () => ({ data: table === "branding" ? { id: "b1", ...state.brandingRow } : { id: "bp1" } }),
    single: async () => ({ data: { id: "bp1", business_name: "Acme" } }),
  };
  return q;
}

vi.mock("@/lib/utils/withAuth", () => ({
  getAuthUser: async () => ({ user: { id: "u1" }, error: null, supabase: { from: query } }),
}));
vi.mock("@/lib/db/businessEconomics", () => ({
  getOrCreateBusinessEconomics: async () => null,
  upsertBusinessEconomics: async () => null,
  getBusinessEconomics: async () => null,
}));

const { POST, GET } = await import("../route");

const post = (body) => POST(new Request("http://x/api/brand-kit", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  state.brandingUpdate = null;
  state.brandingRow = {};
});

describe("saving what they sell", () => {
  it("persists the tagline, trimmed and capped at 160 characters", async () => {
    await post({ tagline: `  ${"a".repeat(200)}  ` });
    expect(state.brandingUpdate.tagline).toBe("a".repeat(160));
  });

  it("persists at most 8 value props, each trimmed, capped, de-duplicated, blanks dropped", async () => {
    const many = ["  Machine washable ", "machine washable", "", "   ", "b".repeat(200),
      ...Array.from({ length: 10 }, (_, i) => `prop ${i}`)];
    await post({ value_props: many });
    const saved = state.brandingUpdate.value_props;
    expect(saved).toHaveLength(8);
    expect(saved[0]).toBe("Machine washable");
    expect(saved[1]).toBe("b".repeat(160));
    expect(saved.filter((v) => v.toLowerCase() === "machine washable")).toHaveLength(1);
  });

  it("leaves both alone when a save does not mention them", async () => {
    await post({ positioning_notes: "Premium" });
    expect(state.brandingUpdate).not.toHaveProperty("tagline");
    expect(state.brandingUpdate).not.toHaveProperty("value_props");
  });

  it("ignores the retired buyer fields on the way in", async () => {
    await post({ pain_points: ["x"], use_cases: ["y"], brand_story: "z" });
    for (const key of ["pain_points", "use_cases", "brand_story"]) {
      expect(state.brandingUpdate).not.toHaveProperty(key);
    }
  });

  it("does not send the retired buyer fields back out", async () => {
    state.brandingRow = { pain_points: ["x"], use_cases: ["y"], brand_story: "z", tagline: "T", value_props: ["v"] };
    const body = await (await GET()).json();
    expect(body.tagline).toBe("T");
    expect(body.value_props).toEqual(["v"]);
    for (const key of ["pain_points", "use_cases", "brand_story"]) expect(body).not.toHaveProperty(key);
  });
});
