import { describe, it, expect } from "vitest";
import { renderStrategyDocument, strategyDocBlocks, strategyDocContext } from "..";
import { conversation, STRATEGY } from "./fixture";
import { renderTestBlock } from "../testBlock";

const ctx = (strategy) => strategyDocContext(conversation(strategy), { productId: "p1" });
const render = (marker, strategy) => strategyDocBlocks(() => ctx(strategy)).find((b) => b.marker === marker).render();
/** The data inside a section's ```blot-<kind> block. */
const data = (text, kind) => JSON.parse(text.match(new RegExp("```blot-" + kind + "\\n(.*)\\n```"))[1]);
const label = (text) => data(text, "label").text;

describe("strategy document sections", () => {
  it("opens with the plan's four numbers as a run, not tiles", () => {
    expect(data(render("{{summary}}"), "runs").items).toEqual([
      { label: "Campaign", value: "Leads, to your website, blot.dev" },
      { label: "Budget", value: "$50 a day" },
      { label: "Goal", value: "$61.70 a lead" },
      { label: "First 30 days", value: "About 24 leads" },
    ]);
  });

  it("charts the cost evidence against the goal, with one benchmark site per note", () => {
    const out = render("{{goal_cost}}");
    const bars = data(out, "bars");
    expect(bars.title).toBe("The goal, and what it rests on");
    expect(bars.unit).toBe("Cost per lead");
    expect(bars.rows.map((r) => [r.label, r.display])).toEqual([["Your ads so far", "$61.70"], ["Benchmark reports", "$94.12"]]);
    expect(bars.rows[1].note).toBe("Range $60.50 to $151.26");
    expect(bars.sources).toEqual([{ text: "superads.ai", url: "https://www.superads.ai/a" }, { text: "aimers.io", url: "https://aimers.io/b" }]);
    expect(bars.lines).toEqual([{ label: "Goal", cents: 6170, display: "$61.70" }]);
    expect(out.endsWith("Your own ads got leads at about $62 each.")).toBe(true);
  });

  it("says what the budget brings in as a sentence, with no table", () => {
    expect(render("{{budget}}")).toBe(
      "At $50 a day that is about 5.7 leads a week, roughly 24 over the first 30 days. Meta needs 50 a week to finish learning, about $445 a day, so this runs learning-limited the whole way: cost per lead will swing and settle slowly.",
    );
  });

  it("names what we are testing and how the winner is picked", () => {
    const out = render("{{test}}");
    expect(label(out)).toBe("What we are testing");
    expect(out).toContain("Which reason gets founders to start a trial?");
    expect(out).toContain("It runs as 2 angles, 2 ads each.");
    // ⚠️ ONE ANSWER: the conversion being bought decides it. The document used to promise
    // "click rate decides first" whenever the strategy had forecast that, and the analyzer
    // would never honor it — a click-ranked read is floored to `directional`, so the call
    // the owner had been promised could not be made. The forecast field is gone.
    expect(out).toContain("Cost per lead decides once each angle has about 25 leads.");
    expect(out).not.toContain("Click rate decides first");
    // ⚠️ IT SAYS HOW LONG. "The call comes once the data gets there" sounds like a short wait; at 12
    // per side against a bar of 25 it is another month, and an owner deciding whether to run this
    // needs that number before they spend.
    expect(out).toContain("short of the 25 a decision needs");
    expect(out).toContain("about 63 days");
  });

  /**
   * ⚠️ MOST OWNERS NEVER CLEAR META'S LEARNING BAR, AND THE DOCUMENT USED TO PROMISE A CLEAN
   * DECISION ANYWAY. Meta needs 50 conversions a week per ad set to finish learning; at a real
   * owner's budget that is often out of reach, so the budget block warns that cost per result will
   * swing while the very next paragraph promised a call at a tidy count. The count arriving is not
   * the same as the count being stable, and the two paragraphs sit next to each other.
   */
  it("says a learning-limited campaign's first call is a lean", () => {
    const out = render("{{test}}", { ...STRATEGY, daily_budget_cents: 5000 });
    expect(out).toContain("learning-limited");
    expect(out).toContain("read the first call as a lean");
  });

  /**
   * ⚠️ THE ONE FIX THAT COSTS NOTHING: fewer sides splits the same budget fewer ways. Tested against
   * `renderTestBlock` directly because the document fixture's angle count is derived, so a third
   * angle added to it does not move `sides_compared` and the branch never runs — a conditional
   * assertion here passed while testing nothing.
   */
  it("offers the free lever when dropping a side would reach the bar sooner", () => {
    const testCtx = (sides, perSide) => ({
      strategy: { test_plan: { compares: "angles", question: "Which reason wins?" }, duration_days: 30 },
      noun: "lead",
      math: { ad_count: sides * 2, angle_count: sides, sides_compared: sides, results_per_side: perSide, views_per_side: 4888, clears_learning: true },
    });
    // 3 sides at 10 each: 75 days to a call, or 50 comparing 2. Worth saying.
    const three = renderTestBlock(testCtx(3, 10));
    expect(three).toContain("short of the 25 a decision needs");
    expect(three).toContain("about 75 days");
    expect(three).toContain("about 50 comparing 2 instead of 3");

    // ⚠️ Two sides have nothing to give up, so no lever is offered.
    const two = renderTestBlock(testCtx(2, 10));
    expect(two).toContain("about 75 days");
    expect(two).not.toContain("instead of");

    // And a campaign that reaches the bar says none of this.
    const fine = renderTestBlock(testCtx(2, 40));
    expect(fine).not.toContain("short of");
    expect(fine).not.toContain("At this pace");
    // "30 days brings each angle" still appears — that is the window, not a shortfall.
    expect(fine).toContain("30 days brings each angle");
  });

  it("keeps the buyer to who they are and when they need it", () => {
    const out = render("{{buyer}}");
    expect(label(out)).toBe("Who the ads are for");
    expect(out).toContain("Founders who run their own Meta ads.");
    expect(out).toContain("They need it when a campaign spends and gets nothing.");
    expect(out).not.toContain("Runs ads by hand");
  });

  it("sets the campaign up in sentences, each with its reason", () => {
    const out = render("{{settings}}");
    expect(label(out)).toBe("How it's set up");
    expect(out).toContain("Leads, with the result landing on your website, blot.dev.");
    expect(out).toContain("Blot converts through a free-trial signup.");
    expect(out).toContain("An Advantage+ audience, so Meta picks who sees each ad, across the United States. The pixel has 94 leads to learn from.");
    expect(out).toContain("Meta sets the bids, no offer, so the ads run at full price, and the window is 30 days with no end date.");
  });

  it("ends by saying exactly what happens after they approve", () => {
    const out = render("{{next_steps}}");
    expect(label(out)).toBe("What happens next");
    expect(out).toContain("1. **You approve this plan** with the button below.");
    expect(out).toContain("2. **I write an image prompt for each of the 4 ads.**");
    const theirs = { ...STRATEGY, ads: STRATEGY.ads.map((a, i) => (i === 0 ? { ...a, creative_source: "owner_asset", asset_id: "x" } : a)) };
    expect(render("{{next_steps}}", theirs)).toContain("2. **I write an image prompt for Ad 2, Ad 3 and Ad 4.**");
  });

  it("renders nothing without a strategy on record", () => {
    strategyDocBlocks(() => strategyDocContext({ metadata: {} }, { productId: "p1" })).forEach((b) => expect(b.render()).toBe(""));
  });
});

describe("renderStrategyDocument", () => {
  it("assembles the whole first proposal in order, with no cards or tables, ending with the approve button", () => {
    const doc = renderStrategyDocument(ctx(), { goButton: "[Approve and write image prompts](/action/go)" });
    const order = [
      "A leads campaign at $50 a day",
      "```blot-runs",
      '{"text":"What I found"}',
      "- **Your pixel recorded 94 leads in 28 days.** Meta has signal to learn from.",
      "```blot-bars",
      "At $50 a day that is about 5.7 leads a week",
      "A signup isn't a paying customer yet.",
      '{"text":"What we are testing"}',
      '{"text":"Who the ads are for"}',
      "```blot-ads",
      '{"text":"How it\'s set up"}',
      "```blot-when",
      '{"text":"Before you launch"}',
      '{"text":"Still open"}',
      '{"text":"What happens next"}',
      "[Approve and write image prompts](/action/go)",
    ];
    const at = order.map((s) => doc.indexOf(s));
    expect(at.every((i) => i >= 0), JSON.stringify(at)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(doc).not.toContain("blot-stats");
    expect(doc).not.toContain("blot-facts");
    expect(doc).not.toContain("## ");
    expect(doc).not.toContain("{{");
  });

  it("leaves out the optional sections when there's nothing in them", () => {
    const doc = renderStrategyDocument(ctx({ ...STRATEGY, tradeoffs: "", fix_before_launch: [], still_open: [] }));
    expect(doc).not.toContain("Before you launch");
    expect(doc).not.toContain("Still open");
    expect(doc).not.toMatch(/\n\n\n/);
  });

  it("is empty without a strategy on record", () => {
    expect(renderStrategyDocument(null)).toBe("");
  });
});
