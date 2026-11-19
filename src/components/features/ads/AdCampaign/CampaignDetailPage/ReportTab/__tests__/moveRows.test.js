/**
 * The board is a single column of cards, one per move, never a grid.
 *
 * It had no render coverage at all, which is how it kept its two-column card grid through a
 * layout decision that replaced it. Renders with `react-dom/server` (no jsdom here); JSX is
 * `createElement` because the runner only transforms `.test.js` as plain JS.
 */
import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReportMoves from "../ReportMoves";

const move = (id, title, goal, rank) => ({
  id,
  action_type: "scale_budget",
  status: "pending",
  priority_rank: rank,
  created_at: "2026-09-23T08:00:00Z",
  signal_data: { title, goal },
});

const render = (props) => renderToStaticMarkup(h(ReportMoves, { campaignId: "c1", ...props }));
const prose = (html) => html.replace(/&[#\w]+;/g, "'").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

describe("the recommendation board", () => {
  const executable = [
    move("a", "Raise your account spend limit", "Meta is throttling delivery.", 1),
    move("b", "Build a second ad before this one tires", "All 14 purchases came from one ad.", 2),
  ];

  it("numbers the moves in Blot's ranked order", () => {
    const html = render({ executable });
    const text = prose(html);
    expect(text).toContain("1");
    expect(text).toContain("Raise your account spend limit");
    expect(text).toContain("Build a second ad before this one tires");
    // The ordinal is decorative — the order it states is the order of the rows — so it is
    // hidden from screen readers rather than read out before every title.
    expect(html).toMatch(/aria-hidden="true"[^>]*>\s*1\s*</);
  });

  /**
   * ⚠️ ONE CARD PER MOVE, IN ONE COLUMN. The owner asked for separate cards (2026-10-28), the
   * same shape as Completed. Never two to a line: a grid reads as options, not a ranked list.
   */
  it("draws one card per move, stacked in a single column", () => {
    const html = render({ executable });
    const cards = (html.match(/rounded-xl border border-slate\/12/g) || []).length;
    expect(cards).toBe(2);
    expect(html).not.toContain("grid-cols-2");
  });

  /**
   * ⚠️ THE ROW KEEPS EVERY CONTROL THE CARD HAD. Owner's instruction, 2026-09-23: rows, and
   * keep the buttons. Proceeding, passing on it and asking about it are three different
   * decisions, and a row is a shape rather than a reason to remove two of them.
   */
  it("keeps all three controls on every open move", () => {
    const text = prose(render({ executable }));
    expect(text).toContain("Do it for me");
    expect(text).toContain("Not now");
    expect(text).toContain("Ask Blot");
  });

  /**
   * ⚠️ THE MAIN BUTTON SAYS WHO DOES THE WORK. Owner's call, 2026-11-18: a move Blot can make on
   * Meta is "Do it for me"; a fix off Meta (the page, the pixel) is the owner's to make, so its
   * main button records that they made it. "Next" on both promised the same help for both.
   */
  it("lets the owner mark an off-Meta fix done, and never offers to do it for them", () => {
    const ledger = [{ id: "l1", kind: "manual_task", status: "open", title: "Reconcile the ad price with the page", created_at: "2026-10-08T10:00:00Z", signal_data: { priority_rank: 1 } }];
    const text = prose(render({ ledger }));
    expect(text).toContain("Mark done");
    expect(text).not.toContain("Do it for me");
    expect(text).not.toContain("Next");
  });

  it("renders nothing at all when there is no live move and no history", () => {
    expect(render({ executable: [] })).toBe("");
  });

  it("says it is working while the analysis streams, rather than an empty board", () => {
    const text = prose(render({ streaming: true, executable }));
    expect(text).toContain("Blot is working out your moves");
    expect(text).not.toContain("Raise your account spend limit");
  });
});
