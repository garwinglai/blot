/**
 * One angle engine (owner call 2026-10-30): an ad with no angle gets one from Blot, never the writer.
 * Owner call later that day: "build the rest" talks the angles through first, like any new ad, and
 * builds straight away only when the owner says to pick.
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
// Blot's last reply put angles up for the empty ads, so the owner has seen them.
const shown = [{ role: "assistant", content: "Here are angles for Ads 2 and 3:\n\n- **Gift buyers who want an easy present.** Why.\n- **Skeptics who want proof.** Why." }];
const run = (input, history = shown) => createGenerateRemainingCreativesTool({ supabase: {}, userId: "u1", history }).execute(input).then(JSON.parse);

beforeEach(() => {
  writeOpenBoxes.mockClear();
  startGeneration.mockClear();
  creatives = [{ ad_index: 0, angle: { label: "Half the cost" } }, { ad_index: 1 }, { ad_index: 2 }];
});

describe("generate_remaining_creatives", () => {
  it("builds nothing until Blot gives every blank ad an angle, and says which", async () => {
    const out = await run({ angles: [{ ad_index: 1, angle: "The gift buyer" }] });
    expect(out).toMatchObject({ error: "needs_angles", ads: ["Ad 3"] });
    expect(out.hint).toMatch(/put angles up for them in chat/);
    expect(out.hint).toMatch(/straight away when they told you to pick/);
    expect(writeOpenBoxes).not.toHaveBeenCalled();
    expect(startGeneration).not.toHaveBeenCalled();
  });

  it("hands the writer Blot's angles by ad, then builds", async () => {
    const out = await run({ angles: [{ ad_index: 1, angle: "The gift buyer" }, { ad_index: 2, angle: "The skeptic" }] });
    expect(out).toMatchObject({ ok: true, started: true });
    expect([...writeOpenBoxes.mock.calls[0][1].angles]).toEqual([[1, "The gift buyer"], [2, "The skeptic"]]);
    expect(startGeneration).toHaveBeenCalledTimes(1);
  });

  it("puts the angles up before building an empty ad, even when asked to build (dogfood 2026-10-30)", async () => {
    const out = await run({ angles: [{ ad_index: 1, angle: "The gift buyer" }, { ad_index: 2, angle: "The skeptic" }] }, [{ role: "assistant", content: "Your 4 ads are ready." }]);
    expect(out).toMatchObject({ error: "angles_not_shown", ads: ["Ad 2", "Ad 3"] });
    expect(writeOpenBoxes).not.toHaveBeenCalled();
  });

  it("builds straight away when the owner left the angles to Blot", async () => {
    const out = await run({ owner_left_angles_to_you: true, angles: [{ ad_index: 1, angle: "The gift buyer" }, { ad_index: 2, angle: "The skeptic" }] }, []);
    expect(out).toMatchObject({ ok: true, started: true });
  });

  it("needs no angles when every open ad already has one", async () => {
    creatives = [{ ad_index: 0, angle: { label: "Half the cost" } }];
    expect((await run({})).ok).toBe(true);
  });
});
