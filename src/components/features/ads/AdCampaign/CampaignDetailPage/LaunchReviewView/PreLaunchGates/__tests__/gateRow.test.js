import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import GateRow from "../GateRow";

const passing = {
  id: "pixel",
  ok: true,
  title: "Conversion pixel ready",
  detail: '"Blot Prod Pixel" is connected and will track conversions for this campaign.',
  value: "Blot Prod Pixel",
};

describe("GateRow", () => {
  it("shows a passing check as its noun and its fact, not the sentence", () => {
    const html = renderToStaticMarkup(h(GateRow, passing));
    expect(html).toContain("Pixel");
    expect(html).toContain("Blot Prod Pixel");
    expect(html).not.toContain("will track conversions");
  });

  it("falls back to the detail when a passing check has no short value", () => {
    const html = renderToStaticMarkup(h(GateRow, { ...passing, value: null }));
    expect(html).toContain("will track conversions");
  });

  it("keeps the sentence and the fix on a failing check", () => {
    const html = renderToStaticMarkup(h(GateRow, {
      id: "pixel",
      ok: false,
      title: "No pixel found",
      detail: "Create one in Events Manager, then check again.",
      cta: { label: "Open Events Manager", href: "https://business.facebook.com/events_manager2/" },
    }));
    expect(html).toContain("No pixel found");
    expect(html).toContain("Create one in Events Manager");
    expect(html).toContain("Open Events Manager");
  });

  it("drops every action once the campaign is on Meta", () => {
    const html = renderToStaticMarkup(h(GateRow, {
      ...passing,
      ok: false,
      locked: true,
      cta: { label: "Open Events Manager", href: "https://example.com" },
    }));
    expect(html).not.toContain("Open Events Manager");
  });

  it("uses an explicit label over the gate's title for rows with no id", () => {
    const html = renderToStaticMarkup(h(GateRow, {
      label: "Ads", title: "Creatives ready", value: "2 ready to push", ok: true,
    }));
    expect(html).toContain("Ads");
    expect(html).toContain("2 ready to push");
    expect(html).not.toContain("Creatives ready");
  });
});
