import { describe, it, expect } from "vitest";
import { buildLinkAdSpec } from "../write";

describe("buildLinkAdSpec — CTA routing", () => {
  it("website ads carry a plain link CTA", () => {
    const spec = buildLinkAdSpec({
      pageId: "p1", imageHash: "h1", link: "https://shop.com/x", message: "m", headline: "h", ctaType: "SHOP_NOW",
    });
    expect(spec.link_data.call_to_action).toEqual({ type: "SHOP_NOW", value: { link: "https://shop.com/x" } });
  });

  it("instant form ads carry lead_gen_form_id on the CTA", () => {
    const spec = buildLinkAdSpec({
      pageId: "p1", imageHash: "h1", link: "https://shop.com/x", message: "m", headline: "h",
      ctaType: "SIGN_UP", leadFormId: "form_123",
    });
    expect(spec.link_data.call_to_action.type).toBe("SIGN_UP");
    expect(spec.link_data.call_to_action.value.lead_gen_form_id).toBe("form_123");
  });

  it("defaults the instant-form CTA to SIGN_UP when no ctaType given", () => {
    const spec = buildLinkAdSpec({ pageId: "p1", imageHash: "h1", message: "m", headline: "h", leadFormId: "form_1" });
    expect(spec.link_data.call_to_action).toEqual({ type: "SIGN_UP", value: { lead_gen_form_id: "form_1" } });
  });

  it("omits the CTA entirely when there's neither a link nor a form", () => {
    const spec = buildLinkAdSpec({ pageId: "p1", imageHash: "h1", message: "m", headline: "h" });
    expect(spec.link_data.call_to_action).toBeUndefined();
  });
});
