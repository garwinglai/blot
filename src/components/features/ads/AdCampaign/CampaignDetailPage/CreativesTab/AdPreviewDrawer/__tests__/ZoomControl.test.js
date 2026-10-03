import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ZoomControl, { ZOOM_STEPS } from "../ZoomControl";

const render = (zoom) => renderToStaticMarkup(h(ZoomControl, { zoom, onChange: () => {} }));
const disabled = (html, label) => new RegExp(`<button[^>]*disabled=""[^>]*aria-label="${label}"`).test(html);

describe("ZoomControl", () => {
  it("starts at the whole ad, with nowhere further out to go", () => {
    const html = render(1);
    expect(html).toContain("100%");
    expect(disabled(html, "Zoom out")).toBe(true);
    expect(disabled(html, "Zoom in")).toBe(false);
  });

  it("stops zooming in at the last step", () => {
    const html = render(ZOOM_STEPS.at(-1));
    expect(html).toContain(`${ZOOM_STEPS.at(-1) * 100}%`);
    expect(disabled(html, "Zoom in")).toBe(true);
    expect(disabled(html, "Zoom out")).toBe(false);
  });
});
