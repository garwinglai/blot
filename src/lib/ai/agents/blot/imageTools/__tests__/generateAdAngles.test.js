/**
 * One angle engine (owner call 2026-10-30): Blot settles the angle in chat and generate_ad makes it.
 * The writer never picks one here, except for an ad the owner described themselves.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const makeChatAds = vi.fn();
vi.mock("../makeChatAds", () => ({ makeChatAds: (...a) => makeChatAds(...a) }));
vi.mock("../resolveAdProduct", () => ({ resolveAdProduct: async () => ({ ok: true, productId: "p1", productUrls: [] }), productNotResolved: (p) => p }));
vi.mock("../chatAdProgress", () => ({ chatAdProgress: () => ({ settle: () => {}, fail: () => {} }) }));
vi.mock("@/services/brand/businessFacts", () => ({ loadCustomerQuotes: async () => [] }));

const { createGenerateAdTool, writerAsk } = await import("../generateAd");
const run = (input) => createGenerateAdTool({ supabase: {}, userId: "u1" }).execute(input).then(JSON.parse);

beforeEach(() => {
  makeChatAds.mockReset().mockResolvedValue({ ads: [{ entry: { id: "img_1" }, idea: { argument: "a" }, ad: { hook: "h" } }] });
});

describe("generate_ad takes the angles Blot settled in chat", () => {
  it("makes one ad per angle, with what the owner said and the agreed picture", async () => {
    await run({ angles: ["Host the holidays", "No project managing"], owner_said: "both of those", picture: "a full table" });
    expect(makeChatAds.mock.calls[0][1]).toMatchObject({
      angles: ["Host the holidays", "No project managing"],
      ownerSaid: "both of those. Agreed about the picture: a full table",
    });
  });

  it("refuses to make an ad with no angle, so the writer never picks one", async () => {
    expect((await run({ owner_said: "you pick" })).error).toBe("needs_angle");
    expect(makeChatAds).not.toHaveBeenCalled();
  });

  it("makes an ad the owner described exactly, with no angle", async () => {
    await run({ owner_said: "make this", picture: "a split screen that says Before / After" });
    expect(makeChatAds.mock.calls[0][1]).toMatchObject({ picture: "a split screen that says Before / After", ownerSaid: "make this" });
    expect(makeChatAds.mock.calls[0][1].angles).toBeUndefined();
  });

  it("joins what the owner said and the picture only when there is one", () => {
    expect(writerAsk("go", null)).toBe("go");
    expect(writerAsk("", "")).toBe("");
  });
});
