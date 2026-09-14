import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ProductRow from "../ProductRow";
import ProductNumberField from "../ProductNumberField";
import ProductModal from "../ProductModal/ProductModal";
import NumpadInput from "@/components/ui/Numpad/NumpadInput";

/**
 * The product row, rendered to static markup with `react-dom/server` (no jsdom).
 * JSX is written as `createElement` because the runner only transforms
 * `.test.js` as plain JS.
 */

const PRODUCT = {
  id: "manual-1",
  dbId: "uuid-1",
  title: "Whisker Jar",
  description: "A keepsake jar.",
  product_url: "https://shop.example.com/products/whisker-jar",
  price_cents: 4900,
  aov_cents: 7200,
  margin_percent: 62,
  product_type: null,
};

const IMAGE = { id: "a1", url: "https://img/1", thumb_url: "https://img/1t", name: "front" };

const row = (product = PRODUCT, images = [IMAGE]) =>
  renderToStaticMarkup(h(ProductRow, { product, images, onToggleSelect: () => {} }));

describe("the product row's link", () => {
  /** The resting link and its edit input share one box, so the row does not jump on click. */
  it("wears the same box resting as it does being edited", () => {
    const html = row();
    // The LAST occurrence: the first is the href on the new-tab link, which
    // sits ahead of the address.
    const at = html.lastIndexOf("shop.example.com/products/whisker-jar");
    const openingTag = html.slice(html.lastIndexOf("<span", at), at);
    expect(openingTag).toContain("py-1");
    expect(openingTag).toContain("px-1.5");
    expect(openingTag).toContain("border-transparent");
  });

  /** Before the address, because the URL truncates and a trailing control would drift. */
  it("puts the new-tab control before the address", () => {
    const html = row();
    expect(html.indexOf("<a")).toBeLessThan(html.lastIndexOf("shop.example.com"));
  });

  /** The page is one click away, and it must not hand the tab opener over. */
  it("opens the page in a new tab, safely", () => {
    const html = row();
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('href="https://shop.example.com/products/whisker-jar"');
  });

  it("offers no new-tab control when there is no page to open", () => {
    expect(row({ ...PRODUCT, product_url: null })).not.toContain('target="_blank"');
  });
});

describe("the product row's description", () => {
  /** A tick reads as "done". Reading what is there is the actual offer. */
  it("says what the button does when there is one", () => {
    const html = row();
    expect(html).toContain("View description");
    expect(html).not.toContain("Description ✓");
  });

  it("still invites one when there is none", () => {
    expect(row({ ...PRODUCT, description: null })).toContain("+ Description");
  });
});

describe("the product row's image", () => {
  /** One image per product. The row says "change", not "add", and shows no count. */
  it("changes the one image rather than adding to a set", () => {
    const html = row(PRODUCT, [IMAGE, { ...IMAGE, id: "a2" }]);
    expect(html).toContain('aria-label="Change image"');
    expect(html).not.toContain("Add images");
    expect(html).not.toContain("+1");
  });

  it("asks for one when the product has none", () => {
    expect(row(PRODUCT, [])).toContain('aria-label="Add image"');
  });
});

describe("the number fields", () => {
  it("keeps its grid cell, its adornment and a typable value", () => {
    const html = renderToStaticMarkup(
      h(ProductNumberField, { cell: "price", label: "Price", prefix: "$", value: "49.00", onChange: () => {} }),
    );
    expect(html).toContain('data-cell="price"');
    expect(html).toContain('value="49.00"');
    expect(html).toContain('inputMode="decimal"');
  });

  /** The pad is a focus affordance; an unfocused row must not paint twelve of them. */
  it("shows no pad until the field has focus", () => {
    expect(renderToStaticMarkup(h(NumpadInput, { value: "12", onChange: () => {} })))
      .not.toContain("Number pad");
    expect(row()).not.toContain("Number pad");
  });
});

/**
 * Callers keep it mounted and toggle `isOpen`. A form that survived the close
 * would reopen with stale values.
 */
describe("the product modal", () => {
  it("is unmounted while closed", () => {
    expect(renderToStaticMarkup(h(ProductModal, { isOpen: false, onClose: () => {} }))).toBe("");
  });
});
