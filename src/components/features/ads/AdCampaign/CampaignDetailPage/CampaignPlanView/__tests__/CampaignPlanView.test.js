import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import CampaignPlanView from "../CampaignPlanView";

/**
 * The campaign strategy page.
 *
 * ⚠️ THE FIXTURE IS LIFTED FROM LIVE PLAN 540cd2a9 AND ITS COHORT, not written to
 * suit the renderer. That is the plan whose page the owner called horrible, so it is
 * the one the replacement has to be right on.
 *
 * ⚠️ NO TEST-RENDERER DEPENDENCY — no jsdom here and CLAUDE.md bars new libraries, so
 * this uses `react-dom/server`, which ships with React. JSX is `createElement` because
 * the runner only transforms `.test.js` as plain JS.
 */
const PLAN = {
  plan_data: {
    objective: "OUTCOME_LEADS",
    optimization_event: "LEAD",
    daily_budget_cents: 5000,
    schedule: { duration_days: 30 },
    hypothesis: {
      expected_bands: [
        { metric: "cpm", unit: "cost_usd", low: 12, high: 28, display_name: "Cost per 1,000 impressions", source: { cited_sources: [{}, {}, {}] } },
        { metric: "click", unit: "rate_pct", low: 0.8, high: 2, display_name: "Click-through rate", source: { cited_sources: [{}, {}] } },
        { metric: "roas", unit: "ratio", low: 1.5, high: 4, display_name: "Return on ad spend", source: { cited_sources: [{}, {}] } },
      ],
      projected_outcomes: {
        result_basis: "lead",
        confidence: "low",
        projected_cpa_range_cents: { low: 6481, mid: 10340, high: 14198 },
        // ⚠️ `sales_low`/`sales_high` ARE RESULT COUNTS, NOT SALES. computePlanLevel
        // divides total spend by the per-RESULT cpa range, so on this leads plan they
        // are leads. The legacy key is exactly why the reader keys off `result_basis`.
        plan_level: { total_spend_cents: 150000, sales_low: 10, sales_high: 23 },
      },
      expected_unit_economics: { result_basis: "lead", break_even_per_result_cents: 1106 },
    },
    game_plan: {
      checkpoints: [
        { day: 1, type: "launch_health" },
        { day: 7, type: "learning_review" },
        { day: 14, type: "strategy_decision" },
      ],
    },
  },
};

const CREATIVES = [{
  angle: {
    label: "Agency price, without the agency",
    hook: "$3k/month for someone to run your Meta ads. Or $59.",
    awareness: "solution_aware",
    buyer_reason: "They looked at agencies, got quoted a retainer they can't stomach, and want a credible alternative.",
  },
}];

const render = (props) => renderToStaticMarkup(h(CampaignPlanView, props));

describe("the campaign strategy page", () => {
  it("is a strategy, not a diagnosis", () => {
    const html = render({ plan: PLAN, creatives: CREATIVES });
    expect(html).toContain("Campaign strategy");
    // The whole diagnostic register the owner rejected.
    expect(html).not.toMatch(/loses money on every result/i);
    expect(html).not.toMatch(/What Blot chose not to do/i);
    expect(html).not.toMatch(/break-even cost per lead/i);
    expect(html).not.toMatch(/learning phase/i);
  });

  it("leads with the budget, the goal and what Meta chases", () => {
    const html = render({ plan: PLAN, creatives: CREATIVES, product: { title: "Blot" } });
    expect(html).toContain("$50 a day");
    expect(html).toContain("$1,500 over 30 days");
    expect(html).toContain("Bring in leads for Blot");
    expect(html).toContain("lead signups");
  });

  /**
   * ⚠️ THE NOUN COMES FROM `result_basis`, NOT FROM THE KEY. The counts sit on
   * `plan_level.sales_low`/`sales_high` on a plan that buys leads. Reading the key
   * would promise this owner 10 to 23 sales.
   */
  it("says what the budget should buy, in the right noun, hedged when it is an estimate", () => {
    const html = render({ plan: PLAN, creatives: CREATIVES });
    expect(html).toContain("10 to 23 leads over 30 days");
    expect(html).not.toMatch(/10 to 23 sales/);
    expect(html).toContain("not a promise");
  });

  it("drops the expectation row rather than guessing when the plan carries no count", () => {
    const bare = { plan_data: { ...PLAN.plan_data, hypothesis: {
      ...PLAN.plan_data.hypothesis,
      projected_outcomes: { ...PLAN.plan_data.hypothesis.projected_outcomes, plan_level: { total_spend_cents: 150000 } },
    } } };
    const html = render({ plan: bare, creatives: CREATIVES });
    expect(html).not.toContain("What to expect");
    expect(html).toContain("$50 a day");
  });

  /**
   * ⚠️ PHASES COME FROM THE REAL CHECKPOINTS. A house 90-day arc over a 30-day flight
   * would be a plan for a campaign nobody funded.
   */
  it("lays out phases against the real flight, not a house roadmap", () => {
    const html = render({ plan: PLAN, creatives: CREATIVES });
    expect(html).toContain("Days 1 to 7");
    expect(html).toContain("Test the angles");
    expect(html).toContain("Days 7 to 14");
    expect(html).toContain("Read the results and cut");
    expect(html).toContain("Days 14 to 30");
    expect(html).toContain("Back the winners");
    expect(html).not.toContain("90");
  });

  /**
   * ⚠️ THE BAR IS THE ONLY THING ON THE PAGE THAT SAYS THE PHASES ARE UNEQUAL. Read
   * as a list they look like equal thirds; drawn to scale on this flight they are
   * 6 / 7 / 16 days, so more than half the money goes out after the decision to back
   * a winner. A bar with equal segments would be a decoration that lies.
   */
  it("draws the flight to scale, so the phases are not equal thirds", () => {
    const html = render({ plan: PLAN, creatives: CREATIVES });
    const grows = [...html.matchAll(/flex-grow:(\d+);flex-basis:0/g)].map((m) => Number(m[1]));
    // Three segments, three day labels, and the label row above: same spans each time.
    expect(grows).toEqual([6, 7, 16, 6, 7, 16, 6, 7, 16]);
    expect(html).toContain("Day 1");
    expect(html).toContain("Day 30");
  });

  /**
   * ⚠️ ROW ONE IS A PROJECTION, THE REST ARE CITED RANGES. They read off different
   * fields (`projected_cpa_range_cents` vs `expected_bands`) and sat in one table
   * under one heading, so the page has to say which is which.
   */
  it("does not pass its own projection off as a published benchmark", () => {
    const html = render({ plan: PLAN, creatives: CREATIVES });
    expect(html).toContain("Blot projects this at your budget");
    expect(html).toContain("2 sources");
    expect(html).not.toMatch(/Industry ranges for this category/);
  });

  /** CLAUDE.md bars em dashes and semicolons in UI copy, including strings the page inherits. */
  it("carries no em dash or semicolon in its prose", () => {
    const html = render({ plan: PLAN, creatives: CREATIVES, product: { title: "Blot" } });
    // Entities go before tags: renderToStaticMarkup escapes an apostrophe to
    // `&#x27;`, whose trailing semicolon is markup, not prose.
    const prose = html.replace(/&[#\w]+;/g, "'").replace(/<[^>]*>/g, " ");
    expect(prose).not.toContain("—");
    expect(prose).not.toContain(";");
  });

  it("says who the ads are for without naming the awareness ladder", () => {
    const html = render({ plan: PLAN, creatives: CREATIVES });
    expect(html).toContain("already looking for a solution like this and comparing the options");
    expect(html).not.toContain("solution_aware");
    expect(html).not.toMatch(/solution-aware/i);
  });

  it("shows each angle with the reason someone buys, not just the hook", () => {
    const html = render({ plan: PLAN, creatives: CREATIVES });
    expect(html).toContain("Agency price, without the agency");
    expect(html).toContain("$3k/month for someone to run your Meta ads. Or $59.");
    expect(html).toContain("Why they buy:");
    expect(html).toContain("got quoted a retainer they can&#x27;t stomach");
  });

  it("puts the affordable cost above the industry ranges", () => {
    const html = render({ plan: PLAN, creatives: CREATIVES });
    expect(html).toContain("Cost per lead");
    expect(html).toContain("$64.81 to $141.98");
    expect(html).toContain("has to stay under $11.06");
    expect(html).toContain("Return on ad spend");
    expect(html).toContain("1.5x to 4.0x");
  });

  /** The daily cron really runs these; the page may not promise a watch that does not. */
  it("lists the conditions the daily monitor actually evaluates", () => {
    const html = render({ plan: PLAN, creatives: CREATIVES });
    expect(html).toContain("every morning");
    expect(html).toContain("does not change anything on its own");
    expect(html).toMatch(/stops delivering/i);
  });

  it("drops a section rather than inventing content for it", () => {
    const html = render({ plan: PLAN, creatives: [] });
    expect(html).not.toMatch(/Angles being tested|The angle being tested/);
    expect(html).toContain("Test the angles");
  });

  it("has an honest empty state and survives a null plan", () => {
    expect(() => render({ plan: null })).not.toThrow();
    expect(render({ plan: { plan_data: { campaign_name: "Untitled" } } }))
      .toContain("has not worked out the strategy");
    expect(render({ plan: null, loading: true })).toContain("Loading the campaign strategy");
  });
});
