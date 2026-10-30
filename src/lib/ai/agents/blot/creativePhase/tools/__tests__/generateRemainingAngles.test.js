/**
 * One angle engine (owner call 2026-10-30): the build button is the owner asking Blot to build, so
 * an ad with no angle gets one from Blot in that turn, and the writer never picks it.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

let creatives = [];
const writeOpenBoxes = vi.fn(async (_ctx, { creatives: c }) => c);
const startGeneration = vi.fn();
vi.mock("../sharedHelpers", () => ({
  resolvePlanId: () => ({ planId: "plan1" }),
  verifyPlan: async () => ({ ok: true, plan: { id: "plan1", plan_data: {} } }),
  loadDraft: async () => ({ creatives }),
}));
vi.mock("../startGeneration", () => ({ startGeneration: (...a) => startGeneration(...a) }));
vi.mock("../../generation/writeOpenBoxes", async (orig) => ({ ...(await orig()), writeOpenBoxes: (...a) => writeOpenBoxes(...a) }));

const { createGenerateRemainingCreativesTool } = await import("../generateRemainingCreatives");
const run = (input) => createGenerateRemainingCreativesTool({ supabase: {}, userId: "u1" }).execute(input).then(JSON.parse);

beforeEach(() => {
  writeOpenBoxes.mockClear();
  startGeneration.mockClear();
  creatives = [{ ad_index: 0, angle: { label: "Half the cost" } }, { ad_index: 1 }, { ad_index: 2 }];
});

describe("generate_remaining_creatives", () => {
  it("builds nothing until Blot gives every blank ad an angle, and says which", async () => {
    const out = await run({ angles: [{ ad_index: 1, angle: "The gift buyer" }] });
    expect(out).toMatchObject({ error: "needs_angles", ads: ["Ad 3"] });
    expect(out.hint).toMatch(/do not ask them/);
    expect(writeOpenBoxes).not.toHaveBeenCalled();
    expect(startGeneration).not.toHaveBeenCalled();
  });

  it("hands the writer Blot's angles by ad, then builds", async () => {
    const out = await run({ angles: [{ ad_index: 1, angle: "The gift buyer" }, { ad_index: 2, angle: "The skeptic" }] });
    expect(out).toMatchObject({ ok: true, started: true });
    expect([...writeOpenBoxes.mock.calls[0][1].angles]).toEqual([[1, "The gift buyer"], [2, "The skeptic"]]);
    expect(startGeneration).toHaveBeenCalledTimes(1);
  });

  it("needs no angles when every open ad already has one", async () => {
    creatives = [{ ad_index: 0, angle: { label: "Half the cost" } }];
    expect((await run({})).ok).toBe(true);
  });
});
