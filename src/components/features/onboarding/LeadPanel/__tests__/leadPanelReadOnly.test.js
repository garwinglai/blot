import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement as h } from "react";
import { ReadOnlyFields } from "@/components/ui";
import BusinessContextSection from "@/components/features/brand/BusinessContextSection/BusinessContextSection";

/**
 * ⚠️ The real components, rendered, not the source files read. "Nothing on
 * /start is editable" is a guarantee about what reaches a browser, and a test
 * that greps for the word `readOnly` passes just as happily when the provider
 * has been unwrapped from around the sections. renderToStaticMarkup is enough:
 * these are the same shared files Settings uses, so the thing under test is
 * whether the context actually reaches them.
 *
 * No jsdom: this repo renders React to a string for tests like this rather
 * than standing up a DOM — see project_ui_input_label_association.
 */
const business = {
  business_name: "Apple",
  business_description: "Consumer electronics.",
  industry: "Electronics & Gadgets",
  source_url: "https://apple.com",
};

const render = (node, { readOnly }) =>
  renderToStaticMarkup(readOnly ? h(ReadOnlyFields, null, node) : node);

const businessSection = (opts) =>
  render(h(BusinessContextSection, { business, onUpdate: () => {}, hideAddress: true }), opts);


describe("the brand kit at /start takes no edits", () => {
  it("marks every text field read-only", () => {
    const html = businessSection({ readOnly: true });
    // Both primitives, so neither can be the one that was missed.
    expect(html).toMatch(/<input[^>]*readOnly/i);
    expect(html).toMatch(/<textarea[^>]*readOnly/i);
    expect(html).toContain("Apple");
    expect(html).toContain("Consumer electronics.");
  });

  it("still shows the values, because reading them is the point", () => {
    // ⚠️ Not `disabled`: that greys the answer to 50% and drops it out of the
    // tab order, on a panel whose whole job is to be read. See ReadOnlyFields.
    //
    // ⚠️ Matched as an attribute, not a substring: `disabled:opacity-50` is a
    // Tailwind class on every one of these fields, so looking for "disabled="
    // would pass on markup that genuinely is disabled.
    expect(businessSection({ readOnly: true })).not.toMatch(/<(input|textarea)[^>]*\sdisabled[=>\s]/i);
  });

  it("leaves Settings alone: no provider, no read-only", () => {
    expect(businessSection({ readOnly: false })).not.toMatch(/readonly/i);
  });

  it("does not let the industry picker open", () => {
    const locked = businessSection({ readOnly: true });
    expect(locked).toContain("Electronics &amp; Gadgets");
    expect(locked).toContain('aria-disabled="true"');
  });
});

describe("the /start brand kit", () => {
  it("scrolls through Business, Brand and a walled Business Context", async () => {
    const { default: LeadBrandKit } = await import("../LeadBrandKit");
    const html = renderToStaticMarkup(h(LeadBrandKit, {
      business,
      logoUrl: "https://apple.com/logo.png",
      colors: ["#000000"],
      fonts: ["SF Pro", "SF Pro"],
      locked: { value_props: 3 },
      onUnlock: () => {},
    }));
    for (const label of [">Business<", ">Brand<", ">Business Context<"]) expect(html).toContain(label);
    expect(html).toContain("Consumer electronics.");
    expect(html).toMatch(/<textarea[^>]*readOnly/i);
    expect(html).toContain("#000000");
    expect(html.match(/SF Pro/g)).toHaveLength(1);
    expect(html).toContain("I found 3 selling points");
    expect(html).toContain("Finish signing up");
  });
});
