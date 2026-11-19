/**
 * Every Recommendations card reads in the same order: number, title, date, why, then one footer
 * row of its main button, "Not now" and "Ask Blot". Each card type used to lay itself out, and the
 * owner had to relearn where the buttons and the date were on every card (2026-11-19).
 */
import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReportMoves from "../ReportMoves";

const at = "2026-08-26T08:00:00Z";
const executable = [{ id: "a", action_type: "test_new_angle", status: "pending", priority_rank: 1, created_at: at, signal_data: { title: "Build relaunch on the automation angle" }, proposed_value: { summary: "Your only lead came from the automation angle." } }];
const ledger = [{ id: "b", kind: "manual_task", status: "open", priority_rank: 2, created_at: at, title: "Fix the page to capture leads", detail: "The 3-month challenge is unnamed." }];
const questions = [{ id: "q", kind: "question", status: "open", created_at: at, title: "What share of free trials become paid?", detail: "It decides break-even.", signal_data: { answer_kind: "ratio" } }];

const html = renderToStaticMarkup(h(ReportMoves, { campaignId: "c1", executable, ledger, questions }));
// One string per card box, as the owner reads it.
const cards = html.split('<div class="rounded-xl border').slice(1).map((c) => c.slice(c.indexOf(">") + 1).replace(/&[#\w]+;/g, "'").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().replace(/ Questions$/, ""));

describe("a Recommendations card", () => {
  it("puts the date beside the title and the buttons in one row at the foot, on every type", () => {
    expect(cards).toHaveLength(3);
    expect(cards[0]).toMatch(/^1 Build relaunch on the automation angle \d+ days ago Your only lead came from the automation angle\. Do it for me Not now Ask Blot$/);
    expect(cards[1]).toMatch(/^2 Fix the page to capture leads \d+ days ago The 3-month challenge is unnamed\. Mark done Not now Ask Blot$/);
    expect(cards[2]).toMatch(/^1 What share of free trials become paid\? \d+ days ago It decides break-even\. Submit Not now Ask Blot$/);
  });

  it("never says Flagged, since the date beside the title needs no label", () => {
    for (const c of cards) expect(c).not.toContain("Flagged");
  });
});
