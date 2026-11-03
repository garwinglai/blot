import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ProductDetailFields from "../ProductModal/ProductDetailFields";
import { valueFieldFor } from "@/constants/productValueField";

const set = new Proxy({}, { get: () => () => {} });
const render = (productType) => renderToStaticMarkup(h(ProductDetailFields, { fields: { title: "", price: "", url: "", aov: "12.00", customerValue: "118.00", closeRate: "25", margin: "", productType, description: "" }, set }));

// Owner call 2026-11-03: the AOV input follows the product type.
describe("the product's value field", () => {
  it("is lifetime value for a subscription, value per customer for a service, AOV otherwise", () => {
    expect(render("subscription")).toMatch(/Lifetime value/);
    expect(render("subscription")).toMatch(/118\.00/);
    expect(render("service")).toMatch(/Value per customer/);
    expect(render("physical_product")).toMatch(/AOV/);
    expect(render("physical_product")).toMatch(/12\.00/);
  });
  it("edits customer_value_cents or aov_cents by type", () => {
    expect(valueFieldFor("subscription").key).toBe("customer_value_cents");
    expect(valueFieldFor("digital_product").key).toBe("aov_cents");
  });
  it("shows the close rate for a subscription or a service only", () => {
    expect(render("subscription")).toMatch(/Signups who pay/);
    expect(render("service")).toMatch(/Leads who buy/);
    expect(render("physical_product")).not.toMatch(/Signups who pay|Leads who buy/);
  });
});
