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
    expect(html).not.toContain("Blot&#x27;s full read");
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
