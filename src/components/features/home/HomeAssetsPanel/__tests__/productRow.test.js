import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ProductRow from "../ProductRow";
import ProductNumberField from "../ProductNumberField";
import ProductModal from "../ProductModal/ProductModal";
import NumpadInput from "@/components/ui/Numpad/NumpadInput";

/**
 * The product row, rendered.
 *
 * ⚠️ A RENDER TEST WITH NO TEST-RENDERER DEPENDENCY — there is no jsdom here and
 * CLAUDE.md bars new libraries, but `react-dom/server` ships with React and
 * static markup is enough for every claim below. JSX is written as
 * `createElement` because the runner only transforms `.test.js` as plain JS.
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
  /**
   * ⚠️ THE RESTING LINK USED TO BE A BARE <p> WITH NO VERTICAL PADDING AND NO
   * BORDER. Clicking it swapped in an input that had both, so the row grew 4px
   * on click and shrank again on blur — the line moved under the cursor every
   * time. Both halves wear the same box now, and that is only checkable in
   * markup.
   */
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

  /**
   * ⚠️ AHEAD OF THE ADDRESS, NOT AFTER IT. The URL truncates to whatever room
   * the row has, so a control parked on its right edge lands at a different
   * distance on every row and drifts as the panel is resized. On the left it
   * has a fixed home.
   */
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
  /**
   * ⚠️ ONE IMAGE. Every generator reads the first asset and no other, so a
   * gallery only ever made the choice look optional. The row says "change",
   * not "add", and never advertises a count it does not use.
   */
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
 * ⚠️ TWO CALLERS KEEP IT MOUNTED AND TOGGLE `isOpen`. A form that survived the
 * close would open showing the last half-typed product — or one row's values
 * after a different row was clicked.
 */
describe("the product modal", () => {
  it("is unmounted while closed", () => {
    expect(renderToStaticMarkup(h(ProductModal, { isOpen: false, onClose: () => {} }))).toBe("");
  });
});
