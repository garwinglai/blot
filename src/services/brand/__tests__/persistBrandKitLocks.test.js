/**
 * A re-import writes over the brand kit, except for what the owner locked.
 * The database is a stub that records every write, so these read what
 * persistBrandKit actually sends.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/playbooks/industryBenchmarks", () => ({ lookupIndustryBenchmarks: () => ({ cpa: 1 }) }));
vi.mock("@/services/assets", () => ({ getImageExtension: () => ".png" }));

const { persistBrandKit } = await import("../persistBrandKit");

let db;
function makeSupabase({ row, missingColumn = false }) {
  db = { writes: [], selects: [] };
  const from = (table) => {
    const q = {
      select: (cols) => { db.selects.push({ table, cols }); q._cols = cols; return q; },
      eq: () => q,
      maybeSingle: async () => {
        if (missingColumn && q._cols.includes("locked_fields")) {
          return { data: null, error: { code: "42703", message: "column branding.locked_fields does not exist" } };
        }
        return { data: row, error: null };
      },
      update: (update) => { db.writes.push({ table, update }); return { eq: async () => ({ error: null }) }; },
    };
    return q;
  };
  return { from };
}

const analysis = {
  business_name: "Scan Co", industry: "Retail", business_description: "Scanned words",
  target_audience: "Scanned buyers", colors: ["#111111", "#222222"], typography_hints: ["Modern"],
  voice: { a: "Warm" }, words_to_avoid: ["cheap"], value_props: ["New A", "New B"],
};

const run = (supabase) => persistBrandKit({ supabase, userId: "u1", url: "https://x.com", analysis, businessProfileId: "bp1" });
const write = (table) => db.writes.find((w) => w.table === table && !("industry_benchmarks" in w.update))?.update;

beforeEach(() => { db = null; });

describe("persistBrandKit and the owner's locks", () => {
  it("overwrites everything when nothing is locked", async () => {
    await run(makeSupabase({ row: { id: "b1", value_props: ["Old"], locked_fields: {} } }));
    expect(write("business_profiles").business_description).toBe("Scanned words");
    expect(write("branding").value_props).toEqual(["New A", "New B"]);
    expect(write("branding")).toHaveProperty("brand_colors");
  });

  it("skips locked fields on both tables", async () => {
    const locked_fields = { fields: ["business_description", "industry", "brand_colors", "brand_voice", "value_props"] };
    await run(makeSupabase({ row: { id: "b1", value_props: ["Mine"], locked_fields } }));
    const bp = write("business_profiles");
    expect(bp).not.toHaveProperty("business_description");
    expect(bp).not.toHaveProperty("industry");
    expect(bp.business_name).toBe("Scan Co");
    const br = write("branding");
    for (const key of ["brand_colors", "brand_voice", "value_props"]) expect(br).not.toHaveProperty(key);
    // Words to avoid are the owner's to say: a scan never writes them.
    expect(br).not.toHaveProperty("words_to_avoid");
    // A locked industry keeps the benchmarks looked up for it.
    expect(db.writes.some((w) => "industry_benchmarks" in w.update)).toBe(false);
  });

  it("keeps locked what-it-does items first and replaces the rest", async () => {
    const row = { id: "b1", value_props: ["Old one", "Mine", "Old two"], locked_fields: { value_props: ["Mine"] } };
    await run(makeSupabase({ row }));
    expect(write("branding").value_props).toEqual(["Mine", "New A", "New B"]);
  });

  it("leaves locked Voice fields exactly as they are, and merges them when unlocked", async () => {
    const feedstock = { declined: false, positioning_notes: "Scanned positioning", brand_voice_examples: ["A quote from the site"] };
    const row = (locked_fields) => ({ id: "b1", value_props: [], positioning_notes: "", brand_voice_examples: ["My line"], locked_fields });
    const withScan = (supabase) => persistBrandKit({ supabase, userId: "u1", url: "https://x.com", analysis, feedstock, businessProfileId: "bp1" });

    await withScan(makeSupabase({ row: row({ fields: ["positioning_notes", "brand_voice_examples"] }) }));
    expect(write("branding")).not.toHaveProperty("positioning_notes");
    expect(write("branding")).not.toHaveProperty("brand_voice_examples");

    await withScan(makeSupabase({ row: row({}) }));
    expect(write("branding").positioning_notes).toBe("Scanned positioning");
    expect(write("branding").brand_voice_examples).toEqual(["My line", "A quote from the site"]);
  });

  it("still saves the whole scan when the locks column does not exist yet", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await run(makeSupabase({ row: { id: "b1", value_props: [] }, missingColumn: true }));
    expect(write("branding").value_props).toEqual(["New A", "New B"]);
    expect(write("business_profiles").industry).toBe("Retail");
    warn.mockRestore();
  });
});
