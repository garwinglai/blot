import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ProductRow from "../ProductRow";
import ProductNumberField from "../ProductNumberField";
import ProductModal from "../ProductModal/ProductModal";
import NumpadInput from "@/components/ui/Numpad/NumpadInput";
import { LINK_FIELD } from "../productRowStyles";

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
    // A border at rest too, transparent — the box is held, not drawn.
    expect(openingTag).toContain("border-transparent");
  });

  /** Clicking a field must not resize it. Both states wear LINK_FIELD, so the
      footprint is identical whether the address is resting or being typed. */
  it("holds one footprint whether it is resting or being edited", () => {
    const at = row().lastIndexOf("shop.example.com/products/whisker-jar");
    const openingTag = row().slice(row().lastIndexOf("<span", at), at);
    LINK_FIELD.split(" ").forEach((cls) => expect(openingTag).toContain(cls));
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

  /** An empty field that only appears on hover leaves nothing to aim at. Plum
      is how the row says "not set yet" — the same signal the description uses. */
  it("shows the invitation to add one without waiting for a hover", () => {
    const html = row({ ...PRODUCT, product_url: null });
    const at = html.indexOf("Add website link");
    const openingTag = html.slice(html.lastIndexOf("<span", at), at);
    expect(openingTag).toContain("text-plum");
    expect(openingTag).not.toContain("opacity-0");
  });
});

describe("the product row's description", () => {
  /** A tick reads as "done". Saying which of the two states it is beats it. */
  it("says what the button does when there is one", () => {
    const html = row();
    expect(html).toContain("Description");
    expect(html).not.toContain("Add description");
    expect(html).not.toContain("Description ✓");
  });

  /** It opens a panel below the row, so it wears a disclosure's chevron. */
  it("reports whether it is open", () => {
    expect(row()).toContain('aria-expanded="false"');
  });

  it("still invites one when there is none", () => {
    const html = row({ ...PRODUCT, description: null });
    expect(html).toContain("Add description");
    // Visible at rest, not revealed by hovering the row.
    const at = html.indexOf("Add description");
    const openingTag = html.slice(html.lastIndexOf("<button", at), at);
    expect(openingTag).not.toContain("opacity-0");
    expect(openingTag).toContain("text-plum");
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
