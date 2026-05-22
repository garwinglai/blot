import { describe, it, expect } from "vitest";
import { ctaLabel, CTA_LABELS } from "../ctaLabels";

describe("ctaLabel", () => {
  it("returns null for falsy input", () => {
    expect(ctaLabel(null)).toBeNull();
    expect(ctaLabel(undefined)).toBeNull();
    expect(ctaLabel("")).toBeNull();
  });

  it("returns the mapped display label for known CTAs", () => {
    expect(ctaLabel("SHOP_NOW")).toBe("Shop Now");
    expect(ctaLabel("LEARN_MORE")).toBe("Learn More");
    expect(ctaLabel("GET_OFFER")).toBe("Get Offer");
    expect(ctaLabel("DONATE_NOW")).toBe("Donate");
    expect(ctaLabel("USE_APP")).toBe("Open App");
  });

  it("falls back to title-case underscored value for unknown CTAs", () => {
    expect(ctaLabel("MAKE_RESERVATION")).toBe("Make Reservation");
    expect(ctaLabel("CUSTOM_CTA")).toBe("Custom Cta");
  });

  it("covers every Meta CTA we have on record", () => {
    const expectedKeys = [
      "SHOP_NOW",
      "LEARN_MORE",
      "SIGN_UP",
      "SUBSCRIBE",
      "ORDER_NOW",
      "GET_OFFER",
      "GET_QUOTE",
      "CONTACT_US",
      "DOWNLOAD",
      "BOOK_TRAVEL",
      "APPLY_NOW",
      "WATCH_MORE",
      "LISTEN_NOW",
      "DONATE_NOW",
      "PLAY_GAME",
      "INSTALL_NOW",
      "USE_APP",
      "SEND_MESSAGE",
    ];
    for (const k of expectedKeys) {
      expect(CTA_LABELS[k], `missing label for ${k}`).toBeTruthy();
    }
  });
});
