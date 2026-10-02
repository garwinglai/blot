import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement as h } from "react";
import BusinessContextSection from "../BusinessContextSection";

const business = { business_name: "Acme", business_description: "Roof repair in Austin", target_audience: "" };

describe("Description and Audience", () => {
  it("open a drawer in the Brand Kit instead of editing inline", () => {
    const html = renderToStaticMarkup(h(BusinessContextSection, { business, onUpdate: () => {}, hideAddress: true, onOpenField: () => {} }));
    expect(html).toContain('aria-label="Edit Description"');
    expect(html).toContain("Roof repair in Austin");
    expect(html).toContain("Add who buys and what sends them looking");
    expect(html).not.toContain("<textarea");
  });

  it("stay inline boxes in onboarding", () => {
    const html = renderToStaticMarkup(h(BusinessContextSection, { business, onUpdate: () => {}, hideAddress: true }));
    expect(html).not.toContain('aria-label="Edit Description"');
    expect(html.match(/<textarea/g)).toHaveLength(2);
  });
});
