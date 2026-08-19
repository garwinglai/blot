import { describe, it, expect } from "vitest";
import { createSaveProofPointTool } from "../saveProofPoint";
import { PROOF_KEY } from "@/lib/ads/creative/proofInventory";

/**
 * ⚠️ THE COLUMN WAS WRONG AND THE FAILURE WAS SILENT. Shipped 2026-08-19 filtering
 * branding on `business_profile_id`, which does not exist — the column is
 * `business_id`, as savePeoplePreference had it two files away. PostgREST rejects the
 * unknown column, `data` comes back null, and the tool answered "No brand kit on this
 * account yet". Blot reported that to the owner as "Confirmed. SOC 2 Type II is saved
 * as a credential." Nothing was written, and the proof shot stayed locked.
 *
 * So this fake behaves the way PostgREST does: filtering on a column that is not on
 * the row returns an ERROR, never an empty result. A fake that shrugs at an unknown
 * column cannot catch the bug it exists to catch.
 */
const COLUMNS = { branding: ["id", "business_id", "ad_guidance"] };

function fakeSupabase({ guidance = {} } = {}) {
  const state = { branding: { id: "b1", business_id: "p1", ad_guidance: guidance } };
  const writes = [];

  const table = (name) => {
    const q = { _filters: [] };
    q.select = () => q;
    q.eq = (col, val) => {
      if (name === "branding" && !COLUMNS.branding.includes(col)) {
        q._bad = `column branding.${col} does not exist`;
      }
      q._filters.push([col, val]);
      return q;
    };
    q.order = () => q;
    q.limit = () => q;
    q.maybeSingle = async () => {
      if (q._bad) return { data: null, error: { message: q._bad } };
      if (name === "business_profiles") return { data: { id: "p1" }, error: null };
      const matched = q._filters.every(([c, v]) => state.branding[c] === v);
      return { data: matched ? state.branding : null, error: null };
    };
    q.update = (patch) => ({
      eq: async () => { writes.push(patch); Object.assign(state.branding, patch); return { error: null }; },
    });
    return q;
  };
  return { from: table, _writes: writes, _state: state };
}

const run = (sb, args) =>
  createSaveProofPointTool({ supabase: sb, userId: "u1" }).execute(args)
    .then((r) => JSON.parse(r));

describe("save_proof_point", () => {
  it("writes the credential against the column branding actually has", async () => {
    const sb = fakeSupabase();
    const out = await run(sb, { kind: "certification", claim: "SOC 2 Type II certified" });
    expect(out.ok).toBe(true);
    expect(out.recorded).toBe("SOC 2 Type II certified");
    expect(sb._writes).toHaveLength(1);
    expect(sb._state.ad_guidance ?? sb._state.branding.ad_guidance)
      .toMatchObject({ [PROOF_KEY]: [expect.objectContaining({ claim: "SOC 2 Type II certified" })] });
  });

  it("keeps whatever else was already on ad_guidance", async () => {
    const sb = fakeSupabase({ guidance: { synthetic_people_ok: false, lighting_preference: "studio" } });
    await run(sb, { kind: "customer_count", claim: "400 businesses run ads through us" });
    expect(sb._state.branding.ad_guidance.synthetic_people_ok).toBe(false);
    expect(sb._state.branding.ad_guidance.lighting_preference).toBe("studio");
  });

  it("does not stack the same claim twice", async () => {
    const sb = fakeSupabase();
    await run(sb, { kind: "certification", claim: "SOC 2 Type II certified" });
    const second = await run(sb, { kind: "certification", claim: "soc 2 type II CERTIFIED" });
    expect(second.already_had_it).toBe(true);
    expect(second.proof_points_on_file).toBe(1);
  });

  it("refuses a claim too vague to set in a picture, and writes nothing", async () => {
    const sb = fakeSupabase();
    const out = await run(sb, { kind: "result", claim: "up" });
    expect(out.ok).toBe(false);
    expect(sb._writes).toHaveLength(0);
  });

  // ⚠️ THE REGRESSION ITSELF. A read error must never read as "nothing on file",
  // because that is what got reported to the owner as a successful save.
  it("says a read failed instead of claiming the account has no brand kit", async () => {
    const sb = fakeSupabase();
    const broken = { ...sb, from: (n) => (n === "branding"
      ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: "boom" } }) }) }) }
      : sb.from(n)) };
    const out = await run(broken, { kind: "badge", claim: "G2 Leader Spring 2026" });
    expect(out.ok).toBe(false);
    expect(out.error).toMatch(/could not read the brand kit/i);
    expect(out.error).not.toMatch(/no brand kit on this account/i);
  });
});
