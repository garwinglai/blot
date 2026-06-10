import { describe, it, expect, afterEach, vi } from "vitest";
import { composePrefilled } from "../stateHelpers/composePrefilled";

const noProducts = { business: { products: [] } };
const withProducts = { business: { products: [{ id: "p1" }] } };

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("composePrefilled — lead-gen inference seed (flag-gated)", () => {
  it("seeds campaign_mode='lead_gen' for a no-products business when the flag is ON", () => {
    vi.stubEnv("ADAPTIVE_STRATEGIST_ENABLED", "true");
    const next = composePrefilled({ user_inputs: {} }, { contextSnapshot: noProducts });
    expect(next.user_inputs.campaign_mode).toBe("lead_gen");
  });

  it("does NOT seed when the flag is OFF (no-products business stays on product path)", () => {
    vi.stubEnv("ADAPTIVE_STRATEGIST_ENABLED", "false");
    const next = composePrefilled({ user_inputs: {} }, { contextSnapshot: noProducts });
    expect(next.user_inputs?.campaign_mode).toBeUndefined();
  });

  it("does NOT seed for a business that has products (flag ON)", () => {
    vi.stubEnv("ADAPTIVE_STRATEGIST_ENABLED", "true");
    const next = composePrefilled({ user_inputs: {} }, { contextSnapshot: withProducts });
    expect(next.user_inputs?.campaign_mode).toBeUndefined();
  });

  it("never overrides an explicit campaign_mode (flag ON, no products)", () => {
    vi.stubEnv("ADAPTIVE_STRATEGIST_ENABLED", "true");
    const next = composePrefilled({ user_inputs: { campaign_mode: "sales" } }, { contextSnapshot: noProducts });
    expect(next.user_inputs.campaign_mode).toBe("sales");
  });
});
