/**
 * The brand-kit route saves the owner's locks, clamped: known fields only, and
 * an item lock only for an item the list holds. Until the column exists the
 * rest of the save still lands.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const state = { updates: [], brandingRow: {}, missingColumn: false };

function query(table) {
  const q = {
    select: () => q, eq: () => q, order: () => q, limit: () => q,
    update: (row) => {
      if (table === "branding") state.updates.push(row);
      const failed = table === "branding" && state.missingColumn && "locked_fields" in row;
      const error = failed ? { code: "PGRST204", message: "Could not find the 'locked_fields' column of 'branding' in the schema cache" } : null;
      return { eq: async () => ({ error }) };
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
const last = () => state.updates[state.updates.length - 1];

beforeEach(() => {
  state.updates = [];
  state.brandingRow = {};
  state.missingColumn = false;
});

describe("saving locks", () => {
  it("keeps only known fields and item locks for items being saved", async () => {
    await post({
      value_props: ["Machine washable", "No socks"],
      locked_fields: { fields: ["industry", "made_up"], value_props: ["machine washable", "Deleted item"] },
    });
    expect(last().locked_fields).toEqual({ fields: ["industry"], value_props: ["Machine washable"], fact_kinds: [], facts: [] });
  });

  it("checks item locks against the stored list when the save has none", async () => {
    state.brandingRow = { value_props: ["Stored"] };
    await post({ locked_fields: { value_props: ["Stored", "Not there"] } });
    expect(last().locked_fields.value_props).toEqual(["Stored"]);
  });

  it("leaves locks alone when a save does not mention them", async () => {
    await post({ positioning_notes: "Premium" });
    expect(last()).not.toHaveProperty("locked_fields");
  });

  it("saves the rest when the column does not exist yet", async () => {
    state.missingColumn = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await post({ positioning_notes: "Premium", locked_fields: { fields: ["logo"] } });
    expect(res.status).toBe(200);
    expect(last()).not.toHaveProperty("locked_fields");
    expect(last().positioning_notes).toBe("Premium");
    warn.mockRestore();
  });

  it("reads a missing column as nothing locked", async () => {
    const body = await (await GET()).json();
    expect(body.locked_fields).toEqual({ fields: [], value_props: [], fact_kinds: [], facts: [] });
  });
});
