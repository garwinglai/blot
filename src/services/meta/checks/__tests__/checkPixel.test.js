/**
 * checkPixel — the Review-page pixel gate.
 *
 * Identity resolution lives here: pinned pixel verified, stored/single-pixel
 * auto-select handed back via meta.autoSelect, multi-pixel accounts get a
 * picker with meta.recommended. Mocks only the Meta API fetch.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/services/meta/pixel", () => ({
  getPixelsForAdAccount: vi.fn(),
}));

import { getPixelsForAdAccount } from "@/services/meta/pixel";
import { checkPixel } from "../checkPixel";

const INTEGRATION = {
  access_token: "tok",
  ad_account_id: "act_1",
  metadata: {},
};

const SALES_PLAN = {
  objective: "OUTCOME_SALES",
  product_focus: { landing_url: "https://acme.com/shop" },
};

const TWO_PIXELS = [
  { id: "px1", name: "acme.com pixel", last_fired_time: new Date().toISOString() },
  { id: "px2", name: "Shopify pixel", last_fired_time: "2026-06-01T00:00:00Z" },
];

beforeEach(() => {
  vi.clearAllMocks();
});

describe("checkPixel — requirement gating", () => {
  it("returns soft (filtered from UI) when the objective needs no pixel", async () => {
    const gate = await checkPixel({
      planData: { objective: "OUTCOME_AWARENESS" },
      integration: INTEGRATION,
    });
    expect(gate.severity).toBe("soft");
    expect(gate.ok).toBe(true);
    expect(getPixelsForAdAccount).not.toHaveBeenCalled();
  });

  it("stays hard + not-ok when Meta isn't connected", async () => {
    const gate = await checkPixel({ planData: SALES_PLAN, integration: null });
    expect(gate.severity).toBe("hard");
    expect(gate.ok).toBe(false);
  });
});

describe("checkPixel — pinned pixel", () => {
  it("verifies the pinned pixel and shows its name", async () => {
    getPixelsForAdAccount.mockResolvedValue(TWO_PIXELS);
    const gate = await checkPixel({
      planData: { ...SALES_PLAN, pixel_id: "px2" },
      integration: INTEGRATION,
    });
    expect(gate.ok).toBe(true);
    expect(gate.detail).toContain("Shopify pixel");
    expect(gate.meta?.autoSelect).toBeUndefined();
  });

  it("asks for a re-pick when the pinned pixel left the account", async () => {
    getPixelsForAdAccount.mockResolvedValue(TWO_PIXELS);
    const gate = await checkPixel({
      planData: { ...SALES_PLAN, pixel_id: "px_gone" },
      integration: INTEGRATION,
    });
    expect(gate.ok).toBe(false);
    expect(gate.meta?.status).toBe("pinned_missing");
    expect(gate.cta).toBeTruthy();
    // Recommendation offered for the picker, but nothing auto-swapped.
    expect(gate.meta?.recommended?.id).toBe("px1");
  });
});

describe("checkPixel — auto-select (no real choice to make)", () => {
  it("hands back the single account pixel for the route to persist", async () => {
    getPixelsForAdAccount.mockResolvedValue([TWO_PIXELS[0]]);
    const gate = await checkPixel({ planData: SALES_PLAN, integration: INTEGRATION });
    expect(gate.ok).toBe(false); // route flips it after persisting
    expect(gate.meta?.autoSelect?.pixel?.id).toBe("px1");
    expect(gate.meta?.autoSelect?.source).toBe("single_account_pixel");
  });

  it("hands back the stored account-level selection for pinning", async () => {
    getPixelsForAdAccount.mockResolvedValue(TWO_PIXELS);
    const gate = await checkPixel({
      planData: SALES_PLAN,
      integration: { ...INTEGRATION, metadata: { pixel_id: "px2" } },
    });
    expect(gate.ok).toBe(true);
    expect(gate.meta?.autoSelect?.pixel?.id).toBe("px2");
    expect(gate.meta?.autoSelect?.source).toBe("stored_selection");
  });
});

describe("checkPixel — multiple pixels, nothing chosen", () => {
  it("asks the user to pick, with Blot's best guess as a recommendation", async () => {
    getPixelsForAdAccount.mockResolvedValue(TWO_PIXELS);
    const gate = await checkPixel({ planData: SALES_PLAN, integration: INTEGRATION });
    expect(gate.ok).toBe(false);
    expect(gate.meta?.status).toBe("needs_choice");
    expect(gate.meta?.recommended?.id).toBe("px1"); // name matches acme.com
    expect(gate.meta?.recommended?.reason).toMatch(/landing page/i);
  });
});

describe("checkPixel — edge states", () => {
  it("blocks with Events Manager steps when the account has no pixels", async () => {
    getPixelsForAdAccount.mockResolvedValue([]);
    const gate = await checkPixel({ planData: SALES_PLAN, integration: INTEGRATION });
    expect(gate.ok).toBe(false);
    expect(gate.meta?.status).toBe("missing");
  });

  it("doesn't block on a Meta API hiccup (push re-verifies)", async () => {
    getPixelsForAdAccount.mockRejectedValue(new Error("network down"));
    const gate = await checkPixel({ planData: SALES_PLAN, integration: INTEGRATION });
    expect(gate.ok).toBe(true);
  });
});
