import { describe, it, expect, vi } from "vitest";
import { chainMarkerFilters, createStreamedMarkerFilter, replaceMarker } from "../streamedMarkerFilter";

const run = (chunks, render) => {
  const filter = createStreamedMarkerFilter("{{ads}}", render);
  return chunks.map((c) => filter.feed(c)).join("") + filter.flush();
};

describe("createStreamedMarkerFilter", () => {
  it("swaps the placeholder even when a chunk ends partway through it", () => {
    expect(run(["## The ads\n{", "{ad", "s}}\n\nWhy these", " calls"], () => "AD BLOCK")).toBe("## The ads\nAD BLOCK\n\nWhy these calls");
  });

  it("holds back only what could still become the placeholder", () => {
    const filter = createStreamedMarkerFilter("{{ads}}", () => "X");
    expect(filter.feed("Budget: $50 {")).toBe("Budget: $50 ");
    expect(filter.feed("a day}")).toBe("{a day}");
    expect(filter.flush()).toBe("");
  });

  it("renders when the placeholder lands, and lets text without one straight through", () => {
    const render = vi.fn(() => "late");
    expect(run(["no placeholder here"], render)).toBe("no placeholder here");
    expect(render).not.toHaveBeenCalled();
    expect(run(["{{ads}}"], () => "")).toBe("");
    expect(run(["ends with {{"], render)).toBe("ends with {{");
  });

  it("chains filters, each one's output feeding the next, across chunk breaks", () => {
    const chain = chainMarkerFilters([createStreamedMarkerFilter("{{ads}}", () => "ADS"), createStreamedMarkerFilter("{{plan}}", () => "PLAN")]);
    const out = ["a {{ad", "s}} b {{pl", "an}} c {", ""].map((c) => chain.feed(c)).join("") + chain.flush();
    expect(out).toBe("a ADS b PLAN c {");
  });

  it("does the same on finished text", () => {
    expect(replaceMarker("a {{ads}} b", "{{ads}}", () => "X")).toBe("a X b");
    expect(replaceMarker("plain", "{{ads}}", () => "X")).toBe("plain");
  });
});
