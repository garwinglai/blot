/**
 * The card is the whole recommendation, and once done it says what ran, beside Blot's call
 * when the owner chose differently. Renders with `react-dom/server`; JSX is `createElement`.
 */
import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import MoveChange from "../MoveChange";

const prose = (html) => html.replace(/&[#\w]+;/g, "'").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const render = (action) => prose(renderToStaticMarkup(h(MoveChange, { action })));
const proposed_value = { summary: "Raise the daily budget from $100 to $115", budget_cents: 11500 };

describe("MoveChange", () => {
  it("says an ad was turned back on", () => {
    expect(render({ status: "executed", proposed_value: { summary: "Turn Glow Hero back on" }, signal_data: { executed: { action: "resume", entity_name: "Glow Hero", differs: false } } }))
      .toBe("Done: Turned Glow Hero back on.");
  });

  it("shows Blot's exact change on an open card", () => {
    expect(render({ status: "pending", proposed_value })).toBe("Raise the daily budget from $100 to $115");
  });

  it("shows what ran and what Blot recommended when the owner chose differently", () => {
    const text = render({
      status: "executed", proposed_value,
      signal_data: { executed: { action: "scale", from_cents: 10000, budget_cents: 11000, differs: true } },
    });
    expect(text).toContain("Done: Budget changed from $100 to $110.");
    expect(text).toContain("Blot recommended: Raise the daily budget from $100 to $115");
  });

  it("does not repeat Blot's call when the owner did exactly that", () => {
    const text = render({
      status: "executed", proposed_value,
      signal_data: { executed: { action: "scale", from_cents: 10000, budget_cents: 11500, differs: false } },
    });
    expect(text).toBe("Done: Budget changed from $100 to $115.");
  });

  it("shows nothing on a card from before cards held their change", () => {
    expect(render({ status: "pending", proposed_value: {} })).toBe("");
  });
});
