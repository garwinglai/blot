import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import SettingField from "../SettingField";
import { ReadOnlyValue } from "../InlineControls";

const render = (props) => renderToStaticMarkup(h(SettingField, props));

/**
 * ⚠️ THIS IS A TRUNCATION BUG, WHICH MEANS IT NEVER THROWS. "Edit on campaign"
 * shared the value's 20rem cell and took about a third of it, so the ad set's
 * budget row read "$50.00 daily, from the camp…" with a few hundred free pixels
 * to its right. Nothing errors, nothing logs — the answer is just cut off.
 */
describe("a setting with a link to another page", () => {
  it("gives the link a column of its own rather than the value's", () => {
    const html = render({
      label: "Schedule",
      action: h("button", { type: "button" }, "Edit on campaign"),
      children: h(ReadOnlyValue, null, "Starts when you launch · 30 days"),
    });
    // Three tracks: label, value, link. Two would put the link back in the value.
    expect(html).toContain("grid-cols-[11rem_minmax(0,20rem)_auto]");
    // The link is a SIBLING of the value, not inside it.
    const value = html.indexOf("Starts when you launch");
    const link = html.indexOf("Edit on campaign");
    expect(value).toBeGreaterThan(-1);
    expect(link).toBeGreaterThan(value);
    expect(html.slice(value, link)).toContain("</div>");
  });

  it("renders no extra cell when there is nowhere to go", () => {
    const html = render({ label: "Objective", children: h(ReadOnlyValue, null, "Auction") });
    expect(html).toContain("Auction");
    expect(html).not.toContain("Edit on campaign");
  });
});

/**
 * ⚠️ A read-only value holds ONE thing. It used to take an `action` and stand it
 * beside the value inside the same cell, which is how the truncation above
 * happened in the first place.
 */
describe("ReadOnlyValue", () => {
  it("does not take a second thing beside the value", () => {
    const html = renderToStaticMarkup(
      h(ReadOnlyValue, { action: h("button", null, "Edit on campaign") }, "Website"),
    );
    expect(html).toContain("Website");
    expect(html).not.toContain("Edit on campaign");
  });
});
