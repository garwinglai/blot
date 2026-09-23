/**
 * The board is a list of rows, not a grid of cards.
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
   * ⚠️ ONE FRAME, NOT ONE PER MOVE. Each move used to carry its own border, radius and padding,
   * two to a line, so eight of them read as eight objects to weigh instead of one list to work
   * down — and pushed the figures the report is built on most of a screen below the fold.
   */
  it("draws one frame around the whole list rather than a box per move", () => {
    const html = render({ executable });
    const frames = (html.match(/rounded-xl border border-slate\/12/g) || []).length;
    expect(frames).toBe(1);
    expect(html).not.toContain("@min-[640px]:grid-cols-2");
  });

  /**
   * ⚠️ THE ROW KEEPS EVERY CONTROL THE CARD HAD. Owner's instruction, 2026-09-23: rows, and
   * keep the buttons. Proceeding, passing on it and asking about it are three different
   * decisions, and a row is a shape rather than a reason to remove two of them.
   */
  it("keeps all three controls on every open move", () => {
    const text = prose(render({ executable }));
    expect(text).toContain("Next");
    expect(text).toContain("Not now");
    expect(text).toContain("Ask Blot");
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
