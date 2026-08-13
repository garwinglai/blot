import { describe, it, expect } from "vitest";
import { getPlanProductForCreative } from "../planAccessors";

// product_focus is the only product object any plan has ever stored. The
// creative layer reads products-row field names, so the mapping between the two
// is what these lock down — a plan with a real price whose ads print no price is
// the failure this prevents.
const FOCUS = {
  product_id: "88e8cad1-440b-45b7-9763-24841e6f1b0f",
  name: "blot sub",
  price_cents: 5900,
  margin_percent: 75,
  landing_url: "blot.dev",
  image_url: null,
};

describe("getPlanProductForCreative", () => {
  it("maps product_focus onto the field names the creative layer reads", () => {
    expect(getPlanProductForCreative({ product_focus: FOCUS })).toEqual({
      id: "88e8cad1-440b-45b7-9763-24841e6f1b0f",
      title: "blot sub",
      price_cents: 5900,
      aov_cents: null,
      margin_percent: 75,
      product_url: "blot.dev",
      image_url: null,
    });
  });

  it("carries the price through, so the image can print it", () => {
    expect(getPlanProductForCreative({ product_focus: FOCUS }).price_cents).toBe(5900);
  });

  it("accepts landing_page_url, the name the schema documents", () => {
    const p = getPlanProductForCreative({
      product_focus: { ...FOCUS, landing_url: undefined, landing_page_url: "https://blot.dev" },
    });
    expect(p.product_url).toBe("https://blot.dev");
  });

  it("nulls non-numeric money rather than passing undefined downstream", () => {
    const p = getPlanProductForCreative({
      product_focus: { ...FOCUS, price_cents: null, margin_percent: "75" },
    });
    expect(p.price_cents).toBeNull();
    expect(p.margin_percent).toBeNull();
  });

  it("returns null for a legacy bare-string product_focus", () => {
    expect(getPlanProductForCreative({ product_focus: "blot sub" })).toBeNull();
  });

  it("returns null when there is no plan data at all", () => {
    expect(getPlanProductForCreative(null)).toBeNull();
    expect(getPlanProductForCreative({})).toBeNull();
  });
});
