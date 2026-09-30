import { describe, it, expect, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import EditableName from "../EditableName";

const render = (props) => renderToStaticMarkup(h(EditableName, props));

/**
 * ⚠️ WHAT IT SHOWS AND WHAT IT EDITS ARE TWO THINGS. An ad with nothing in it
 * reads "Not built yet"; opening the field on those words would store them as
 * the ad's name the moment anyone pressed Enter.
 */
describe("EditableName", () => {
  it("offers the name as something to click", () => {
    const html = render({ value: "Hero ad", onSave: vi.fn() });
    expect(html).toContain("Hero ad");
    expect(html).toContain("<button");
    expect(html).toContain("Click to rename");
  });

  it("shows the stand-in while editing the real name", () => {
    expect(render({ value: "", display: "Not built yet", onSave: vi.fn() })).toContain("Not built yet");
  });

  it("is plain text with no way in when the draft is read only", () => {
    const html = render({ value: "Hero ad", onSave: vi.fn(), disabled: true });
    expect(html).not.toContain("<button");
    expect(html).toContain("Hero ad");
  });

  it("is plain text when the caller has no write to offer", () => {
    expect(render({ value: "Hero ad" })).not.toContain("<button");
  });

  // ⚠️ A TITLE THAT TRUNCATES HIDES THE PART THAT TELLS TWO AD SETS APART.
  it("wraps a long name instead of cutting it off", () => {
    const html = render({ value: "Retargeting · US · 25–54 · Site visitors 30 days", onSave: vi.fn() });
    expect(html).not.toContain("truncate");
    expect(html).toContain("break-words");
  });

  it("sets a stand-in apart from a real name", () => {
    expect(render({ value: "", display: "Not built yet", onSave: vi.fn() })).toContain("text-slate");
    expect(render({ value: "Hero ad", onSave: vi.fn() })).not.toContain("text-slate font-normal");
  });
});
