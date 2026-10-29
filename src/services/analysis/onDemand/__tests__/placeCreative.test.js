/**
 * A creative move always reaches the guard naming its ad set, picked by Blot, never by a rule.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/ai/core/router", () => ({ generateObjectWithFallback: vi.fn() }));
vi.mock("../reason", () => ({
  buildReasonRequest: () => ({ system: "sys", messages: [{ role: "user", content: [{ type: "text", text: "facts" }] }] }),
  analyzerProviderOptions: () => ({}),
  ANALYZER_MAX_OUTPUT_TOKENS: 1000,
  ANALYZER_CHAIN: "campaignRead",
}));

const { placeCreativeMoves, unplacedCreative } = await import("../placeCreative");

const facts = {
  ad_sets: [{ ref: "adset:0", id: "AS_1" }, { ref: "adset:1", id: "AS_2" }],
  ads: [{ ref: "ad:0", id: "AD_1", adset_ref: "adset:1" }],
};
const creative = (target_ref) => ({ action_type: "refresh_creative", title: "Add a challenger", why: "Nothing new is in test.", target_ref });

describe("unplacedCreative", () => {
  it("finds a creative move with no ad set on a campaign that has a choice", () => {
    expect(unplacedCreative([creative(null)], facts)).toEqual([0]);
  });

  it("leaves alone a move that already names one, directly or through its ad", () => {
    expect(unplacedCreative([creative("adset:0"), creative("ad:0")], facts)).toEqual([]);
  });

  it("is not a choice with one ad set", () => {
    expect(unplacedCreative([creative(null)], { ...facts, ad_sets: [facts.ad_sets[0]] })).toEqual([]);
  });

  it("asks for the ad set a new-angle ad set copies, too", () => {
    expect(unplacedCreative([{ action_type: "test_new_angle", target_ref: null }], facts)).toEqual([0]);
  });

  it("ignores moves that do not add a creative", () => {
    expect(unplacedCreative([{ action_type: "scale_budget", target_ref: null }], facts)).toEqual([]);
  });
});

describe("placeCreativeMoves", () => {
  it("asks Blot, with the full read's request, and lands the move where it chose", async () => {
    const generate = vi.fn().mockResolvedValue({
      object: { placements: [{ move: 1, target_ref: "adset:1", why: "Broad US carries 80% of the sales." }] },
    });
    const recs = [{ action_type: "scale_budget", target_ref: null, why: "x" }, creative(null)];
    const out = await placeCreativeMoves(recs, facts, {}, { generate });

    expect(generate).toHaveBeenCalledOnce();
    const [tier, req] = generate.mock.calls[0];
    expect(tier).toBe("campaignRead"); // Opus only: the analyzer never falls back to Sonnet
    expect(req.messages[0].content.at(-1).text).toContain("1. refresh_creative, Add a challenger");
    expect(out[1].target_ref).toBe("adset:1");
    expect(out[1].why).toBe("Nothing new is in test. Broad US carries 80% of the sales.");
    expect(out[0]).toBe(recs[0]);
  });

  it("does not call the model when every creative move is placed", async () => {
    const generate = vi.fn();
    await placeCreativeMoves([creative("adset:0")], facts, {}, { generate });
    expect(generate).not.toHaveBeenCalled();
  });

  it("ignores an ad set that does not exist, leaving the move for the guard to drop", async () => {
    const generate = vi.fn().mockResolvedValue({ object: { placements: [{ move: 1, target_ref: "adset:7", why: "?" }] } });
    const out = await placeCreativeMoves([creative(null)], facts, {}, { generate });
    expect(out[0].target_ref).toBeNull();
  });

  it("asks a second time when the first answer is unusable", async () => {
    const generate = vi.fn()
      .mockResolvedValueOnce({ object: { placements: [] } })
      .mockResolvedValueOnce({ object: { placements: [{ move: 1, target_ref: "adset:0", why: "Where the winner runs." }] } });
    const out = await placeCreativeMoves([creative(null)], facts, {}, { generate });
    expect(generate).toHaveBeenCalledTimes(2);
    expect(out[0].target_ref).toBe("adset:0");
    expect(out[0].why).toBe("Nothing new is in test. Where the winner runs.");
  });

  it("returns the moves unplaced when the ask fails", async () => {
    const generate = vi.fn().mockRejectedValue(new Error("overloaded"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const out = await placeCreativeMoves([creative(null)], facts, {}, { generate });
    expect(out[0].target_ref).toBeNull();
    expect(generate).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});
