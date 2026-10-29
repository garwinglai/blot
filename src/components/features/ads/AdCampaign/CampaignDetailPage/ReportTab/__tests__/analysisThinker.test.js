/**
 * The checklist on screen while Blot analyzes follows the run's real `step` events, never a
 * timer. Renders with `react-dom/server`; JSX is `createElement`.
 */
import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AnalysisThinker, stepsDone } from "../ReportStates";
import { analysisEtaLine } from "../analysisEta";

describe("stepsDone", () => {
  it("counts the steps before the one the run is on", () => {
    expect(stepsDone(null)).toBe(0);
    expect(stepsDone("numbers")).toBe(0);
    expect(stepsDone("pages")).toBe(2);
    expect(stepsDone("writing")).toBe(3);
  });
});

describe("AnalysisThinker", () => {
  const ticks = (html) => (html.match(/<svg/g) || []).length;

  it("shows nothing done before the first step arrives, however long it takes", () => {
    expect(ticks(renderToStaticMarkup(h(AnalysisThinker, {})))).toBe(0);
  });

  it("ticks off exactly the steps the run has passed", () => {
    const html = renderToStaticMarkup(h(AnalysisThinker, { step: "pages" }));
    expect(ticks(html)).toBe(2);
    expect(html).toContain("Checking your landing page");
  });
});

describe("the clock and estimate", () => {
  it("starts at 0:00 beside the usual range", () => {
    const html = renderToStaticMarkup(h(AnalysisThinker, {}));
    expect(html).toContain("0:00");
    expect(html).toContain("Usually 2 to 3 min");
  });

  it("allows longer when pages are read fresh, and admits it when a run overruns", () => {
    expect(analysisEtaLine(30, { freshPages: true })).toBe("Usually 3 to 4 min");
    expect(analysisEtaLine(3 * 60 + 1)).toBe("Taking longer than usual");
  });
});
