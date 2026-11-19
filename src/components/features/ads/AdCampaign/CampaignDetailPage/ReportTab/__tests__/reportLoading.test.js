/**
 * Clicking Analyze shows the loading checklist at once, alone, and the report prints out once
 * Blot's read starts. Renders with `react-dom/server`; JSX is `createElement`.
 */
import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReportTab from "../ReportTab";

const health = {
  compositeHealth: "healthy",
  signals: { break_even: { headline: "The old verdict from yesterday.", body: "Old read." } },
};
const idle = { running: false, stream: null, error: null };
const render = (report, props = {}) => renderToStaticMarkup(h(ReportTab, { health, moveData: { alerts: [] }, report, ...props }));

describe("the report while Blot analyzes", () => {
  it("swaps the old report for the checklist on the click, before the run is running", () => {
    const html = render(idle, { starting: true });
    expect(html).toContain("Pulling this campaign");
    expect(html).not.toContain("The old verdict from yesterday.");
  });

  it("keeps the checklist alone while the numbers are ready but the read has not started", () => {
    const html = render({ running: true, error: null, stream: { headline: null, body: "", facts: { funnel: {} }, step: "pages" } });
    expect(html).toContain("Checking your landing page");
    expect(html).not.toContain("The full analysis");
  });

  it("prints the report once the read starts", () => {
    const html = render({ running: true, error: null, stream: { headline: "Fresh verdict.", body: "The new read.", facts: null, step: "writing" } });
    expect(html).toContain("Fresh verdict.");
    expect(html).not.toContain("Pulling this campaign");
  });

  it("shows the stored report when nothing is running", () => {
    expect(render(idle)).toContain("The old verdict from yesterday.");
  });
});

describe("the read's two shapes", () => {
  const withBody = (body) => ({ ...health, signals: { break_even: { headline: "Verdict.", body } } });
  const idle = { running: false, stream: null, error: null };

  it("draws a findings read as rows under What Blot found", () => {
    const html = renderToStaticMarkup(h(ReportTab, { health: withBody("## Tracking · problem\n**The lead event fires on page views.** Check it."), moveData: { alerts: [] }, report: idle }));
    expect(html).toContain("What Blot found");
    expect(html).toContain("The lead event fires on page views.");
    expect(html).not.toContain("The full analysis");
  });

  it("keeps an old essay in the folded full analysis", () => {
    const html = renderToStaticMarkup(h(ReportTab, { health: withBody("## Can you trust this\nTwo things."), moveData: { alerts: [] }, report: idle }));
    expect(html).toContain("The full analysis");
    expect(html).not.toContain("What Blot found");
  });
});
