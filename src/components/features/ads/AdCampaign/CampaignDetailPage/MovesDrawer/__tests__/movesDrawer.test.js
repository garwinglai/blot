/**
 * The moves drawer opens by default and splits each finding into exactly one place.
 * Renders with `react-dom/server` (no jsdom here); JSX is `createElement`.
 */
import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import MovesDrawer from "../MovesDrawer";
import { deriveMoves } from "../../ReportTab/reportMoveData";

const move = (id, title, rank) => ({
  id, action_type: "scale_budget", status: "pending", priority_rank: rank,
  created_at: "2026-10-28T08:00:00Z", signal_data: { title, goal: "Why it matters." },
});
const render = (data, props = {}) => renderToStaticMarkup(h(MovesDrawer, { data, campaignId: "c1", ...props }));
const prose = (html) => html.replace(/&[#\w]+;/g, "'").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

describe("the moves drawer", () => {
  it("opens with the moves showing under a plain title, no count", () => {
    const data = deriveMoves({ actions: [move("a", "Raise your budget", 1), move("b", "Build a second ad", 2)] });
    const html = render(data);
    expect(html).toContain('aria-expanded="true"');
    expect(prose(html)).toContain("Recommendations");
    expect(prose(html)).not.toContain("Recommendations 2");
    expect(prose(html)).toContain("Raise your budget");
  });

  it("lists each section in the side nav with its count, and labels the sort", () => {
    const done = { ...move("d", "Paused the weak ad", 3), status: "completed" };
    const data = deriveMoves({ actions: [move("a", "Raise your budget", 1)], completed: [done] });
    const text = prose(render(data));
    expect(text).toContain("Actions (1)");
    expect(text).toContain("Completed (1)");
    expect(text).toContain("Sort by: Most important");
  });

  it("puts Blot's questions in their own section, answered on the card", () => {
    const q = { id: "q", kind: "question", title: "What share of leads become customers?", status: "open", signal_data: { answer_kind: "ratio" } };
    const check = { id: "k", kind: "advisory", title: "Check the form works", status: "open" };
    const data = deriveMoves({ actions: [move("a", "Raise your budget", 1)], ledger: [q, check] });
    expect(data.actionCount).toBe(2);
    expect(data.questionCount).toBe(1);
    const html = render(data);
    const text = prose(html);
    expect(text).toContain("Actions (2)");
    expect(text).toContain("Questions (1)");
    expect(html).toContain('placeholder="For example, 25%"');
    expect(text).toContain("Submit");
    // The question is in the Questions block, after the Actions block.
    expect(text.indexOf("What share of leads")).toBeGreaterThan(text.indexOf("Check the form works"));
  });

  it("leaves a section with nothing in it out of the nav", () => {
    const text = prose(render(deriveMoves({ actions: [move("a", "Raise your budget", 1)] })));
    expect(text).not.toContain("Completed (");
    expect(text).not.toContain("Questions (");
  });

  it("renders nothing when there is no move and no history", () => {
    expect(render(deriveMoves({}))).toBe("");
  });

  it("stays up while the analysis streams, saying it is working", () => {
    const data = deriveMoves({ streaming: true, actions: [move("a", "Raise your budget", 1)] });
    const text = prose(render(data, { streaming: true }));
    expect(text).toContain("Blot is working out your moves");
    expect(text).not.toContain("Raise your budget");
  });
});

describe("deriveMoves", () => {
  it("keeps a broken pixel with the read and puts the spend cap in the drawer", () => {
    const pixel = { id: "p", severity: "critical", signal_data: { key: "pixel_broken" } };
    const cap = { id: "c", severity: "critical", signal_data: { key: "account_spend_cap_reached" } };
    const { alerts, moves, liveCount } = deriveMoves({ diagnoses: [pixel, cap] });
    expect(alerts.map((d) => d.id)).toEqual(["p"]);
    expect(moves.accountCap?.id).toBe("c");
    expect(liveCount).toBe(1);
  });

  it("shows Blot is still writing on its top edge only while the read prints", () => {
    const data = deriveMoves({ streaming: true });
    expect(prose(render(data, { streaming: true, writing: true }))).toContain("Blot is still writing");
    expect(prose(render(data, { streaming: true }))).not.toContain("still writing");
  });
});
