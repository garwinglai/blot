import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import CampaignPlanView from "../CampaignPlanView";

/**
 * The Campaign Plan page.
 *
 * The fixture is taken from a real plan and its cohort, not written to suit the
 * renderer.
 *
 * Renders with `react-dom/server` (no jsdom here). JSX is `createElement` because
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
        // ⚠️ A LEADS PLAN REALLY DOES CARRY THESE. `expected_bands` is a PRODUCT-level
        // catalog, so signup, ROAS and cost-per-visit all sit on one row together and
        // readBenchmarks picks the ones this objective can produce.
        { metric: "roas", unit: "ratio", low: 1.5, high: 4, display_name: "Return on ad spend", source: { cited_sources: [{}, {}] } },
        // ⚠️ `requires` IS REAL AND LOAD-BEARING. resolveExpectedBands records what each band
        // depends on, and every conversion band on a live leads plan carries `pixel_installed`.
        // The page flags those rows, because they stay blank forever on an account whose pixel
        // never fired. Verified against plan 5e859abc.
        { metric: "signup", unit: "rate_pct", low: 2, high: 8, display_name: "Signup rate", requires: ["pixel_installed", "pixel_emq_lead_>=5"], source: { cited_sources: [{}, {}] } },
        { metric: "cpc", unit: "cost_usd", low: 1.2, high: 4, display_name: "Cost per link click", source: { cited_sources: [{}, {}, {}] } },
      ],
      projected_outcomes: {
        result_basis: "lead",
        confidence: "low",
        projected_cpa_range_cents: { low: 6481, mid: 10340, high: 14198 },
        // ⚠️ `sales_low`/`sales_high` are result counts, not sales. On this leads
        // plan they are leads, which is why the reader keys off `result_basis`.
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
const prose = (html) => html.replace(/&[#\w]+;/g, "'").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

describe("the Campaign Plan page", () => {
  it("names every section for what it is", () => {
    const html = render({ plan: PLAN, creatives: CREATIVES });
    // Headings are matched on the decoded text: an apostrophe reaches the markup as
    // `&#x27;`, so a raw match on "When you'll know" fails on a heading that is correct.
    const text = prose(html);
    for (const heading of [
      "What we are aiming for",
      "What we are testing",
      "What we are watching, and what is normal",
      "What we check, and when",
    ]) {
      expect(text, heading).toContain(heading);
    }
    /**
     * ⚠️ THE SUMMARY SECTION MUST STAY GONE. It restated the four facts in the header line
     * one inch above it, which is how two layers end up disagreeing, and it pushed the
     * decision below the fold. Its one unique cell, what Meta optimises for, is a setting
     * and lives on the Setup tab.
     */
    expect(text).not.toContain("Summary");
    expect(text).not.toContain("Planned spend");
    expect(text).not.toContain("Meta optimizes for");
    expect(html).not.toMatch(/What good looks like|How it gets watched|The plan</);
    // None of the diagnostic register belongs on a plan page.
    expect(html).not.toMatch(/loses money on every result/i);
    expect(html).not.toMatch(/break-even cost per lead/i);
    expect(html).not.toMatch(/learning phase/i);
  });

  it("says the goal, the money and the shape of the test in one header line", () => {
    const text = prose(render({ plan: PLAN, creatives: CREATIVES, product: { title: "Blot" } }));
    // The goal leads, because it is the only one of the four that says what this is for.
    expect(text).toContain("Bring in leads for Blot · $50 a day for 30 days · $1,500 total · 1 ad angle");
    // And the product names the page, rather than the words "Campaign Plan".
    expect(text).toContain("Blot");
  });

  it("works out the planned spend from the budget when the projection has no total", () => {
    const bare = { plan_data: { ...PLAN.plan_data, hypothesis: {} } };
    expect(prose(render({ plan: bare, creatives: [] }))).toContain("$1,500 total");
  });

  /**
   * ⚠️ THE COUNT MOVED OUT OF THE SUMMARY, AND SO DID THE RIVAL NUMBER. This used to read
   * "10 to 23 leads" off `plan_level.sales_low/high` while the commitment beside it named
   * one figure. One question may have one answer on one page, so PlanGoal now derives it
   * from the spend and the goal, and the noun still comes from `result_basis` rather than
   * from the `sales_*` key it is stored under.
   */
  it("says what the budget should buy as ONE number, in the right noun", () => {
    const text = prose(render({ plan: PLAN, creatives: CREATIVES }));
    expect(text).toMatch(/That buys \d+ leads/);
    expect(text).not.toContain("10 to 23");
    expect(text).not.toMatch(/\d+ sales/);
    // And it is hedged, on every plan, not only the ones marked low confidence.
    expect(text).toContain("This is an estimate of how it plays out if everything goes to plan");
  });

  it("drops the expected results cell rather than guessing when the plan carries no count", () => {
    const bare = { plan_data: { ...PLAN.plan_data, hypothesis: {
      ...PLAN.plan_data.hypothesis,
      projected_outcomes: { ...PLAN.plan_data.hypothesis.projected_outcomes, plan_level: { total_spend_cents: 150000 } },
    } } };
    const html = render({ plan: bare, creatives: CREATIVES });
    expect(html).not.toContain("Expected results");
    expect(html).toContain("$50 a day");
  });

  // Phases come from the plan's real checkpoints, not a fixed 90-day arc.
  it("lays out phases against the real flight, not a house roadmap", () => {
    const html = render({ plan: PLAN, creatives: CREATIVES });
    expect(html).toContain("Test the angles");
    expect(html).toContain("Read results and cut");
    expect(html).toContain("Back the winners");
    expect(prose(html)).toContain("Days 1 to 7");
    expect(prose(html)).toContain("Days 7 to 14");
    expect(prose(html)).toContain("Days 14 to 30");
    expect(html).not.toContain("90");
  });

  // The bar is drawn to scale (6 / 7 / 16 days here), not in equal thirds.
  it("draws the flight to scale, so the phases are not equal thirds", () => {
    const html = render({ plan: PLAN, creatives: CREATIVES });
    const grows = [...html.matchAll(/flex-grow:(\d+);flex-basis:0/g)].map((m) => Number(m[1]));
    expect(grows).toEqual([6, 7, 16]);
    expect(html).toContain("Day 1");
    expect(html).toContain(">30<");
  });

  it("lists every checkpoint the plan committed to, by name, in day order", () => {
    const text = prose(render({ plan: PLAN, creatives: CREATIVES }));
    /**
     * ⚠️ THE CHECKPOINT TABLE IS GONE, DELIBERATELY. It listed "Day 1 Launch check, Day 7
     * First read, Day 14 Decision" as a schedule, on days buildGamePlan sets from LENGTH
     * ALONE — every 30-day plan in the database carries byte-identical checkpoints. And
     * nothing performs them: monitoring is opt-in on the owner's own cadence. What it was
     * reaching for is the Milestones table, whose days come off the budget.
     */
    expect(text).not.toContain("Launch check");
    expect(text).toMatch(/About day \d+ What a lead really costs you takes 10 leads/);
    /**
     * ⚠️ NO DAY IS PROMISED. Blot checks every morning, so the page may say the checking
     * happens; what it cannot say is what any one check will find. Owner's rule, 2026-09-23:
     * "we do check every day but we can't promise what is happening."
     */
    expect(text).toContain("Blot monitors this campaign every morning once it is live");
    expect(text).toContain("What gets decided depends on what the numbers show, not on the date");
  });

  /**
   * ⚠️ BLOT'S PROJECTION LEFT THIS TABLE ENTIRELY. It used to lead as "Cost per lead, Blot
   * projects this at your budget" under a heading saying these were published ranges, which
   * made one modelled number look like several sources agreed with it. What we plan to pay
   * is stated once, by PlanGoal, above.
   */
  it("keeps its own projection out of the published ranges", () => {
    const text = prose(render({ plan: PLAN, creatives: CREATIVES }));
    expect(text).not.toContain("Blot projects this");
    expect(text).toContain("2 sources");
    // A measure Meta cannot report without a working pixel says so on its own row.
    expect(text).toContain("needs your pixel");
  });

  /**
   * ⚠️ THE BREAK-EVEN IS NOT A FOOTNOTE HERE ANY MORE. It used to ride as grey type under
   * this row ("has to stay under $11.06") — the number deciding whether the campaign can
   * work at all, below the fold, under a table. PlanGoal states it at the top of the page,
   * and this table keeps only what the INDUSTRY pays.
   */
  it("walks the funnel and lands on the measure that decides it, marked", () => {
    const text = prose(render({ plan: PLAN, creatives: CREATIVES }));
    expect(text).not.toContain("has to stay under");
    expect(text).toContain("A lead earns you $11.06");
    expect(text).toMatch(/Share of viewers who click through .*0\.8% to 2\.0% Higher/);
    expect(text).toMatch(/Cost to show your ad 1,000 times .*Lower/);
    /**
     * readBenchmarks returns the deciding measure FIRST, because naming what the campaign is
     * judged on is a data question. Read top to bottom, a table lands on its verdict, so the
     * presentation moves that row to the bottom and marks it. Same rows, better reading order.
     */
    expect(text).toContain("this is the one that decides it");
    expect(text.indexOf("Share of visitors who sign up"))
      .toBeGreaterThan(text.indexOf("Share of viewers who click through"));
  });

  /**
   * ⚠️ THE TABLE IS OBJECTIVE-AWARE NOW, AND IT HAS TO BE. `expected_bands` is a
   * PRODUCT-level catalog, so a leads plan for a SaaS carries return-on-ad-spend and
   * lifetime-value bands — measures a campaign optimising for signups cannot produce.
   * Live traffic plan 3d6b92ef showed exactly that. The catalog is right; choosing from
   * it belongs to readBenchmarks.
   */
  it("shows only the measures the objective can actually produce", () => {
    const leads = prose(render({ plan: PLAN, creatives: CREATIVES }));
    expect(leads).toContain("Share of visitors who sign up");
    expect(leads).not.toContain("Return on ad spend");

    const traffic = { plan_data: { ...PLAN.plan_data, objective: "TRAFFIC" } };
    const text = prose(render({ plan: traffic, creatives: CREATIVES }));
    expect(text).toContain("Cost for one visit to your site");
    expect(text).not.toContain("Share of visitors who sign up");
    expect(text).not.toContain("Return on ad spend");
    // Cost per visit is what a traffic campaign is judged on, so it lands last and marked.
    expect(text.indexOf("Cost for one visit")).toBeGreaterThan(text.indexOf("Cost to show your ad"));
  });

  /** The industry's name for a measure is right for its citation and wrong for the page. */
  it("names every measure in words the owner already owns", () => {
    const text = prose(render({ plan: PLAN, creatives: CREATIVES }));
    for (const jargon of ["Click-through rate", "Cost per 1,000 impressions", "CTR", "CPM", "CPC"]) {
      expect(text, jargon).not.toContain(jargon);
    }
  });

  /** CLAUDE.md bars em dashes and semicolons in UI copy, including strings the page inherits. */
  it("carries no em dash or semicolon in its prose", () => {
    // Entities go before tags: renderToStaticMarkup escapes an apostrophe to
    // `&#x27;`, whose trailing semicolon is markup, not prose.
    const text = prose(render({ plan: PLAN, creatives: CREATIVES, product: { title: "Blot" } }));
    expect(text).not.toContain("—");
    expect(text).not.toContain(";");
  });

  it("says who the ads are for without naming the awareness ladder", () => {
    const html = render({ plan: PLAN, creatives: CREATIVES });
    expect(html).toContain("Written for people already looking for a solution like this and comparing the options");
    expect(html).not.toContain("solution_aware");
    expect(html).not.toMatch(/solution-aware/i);
  });

  it("shows each angle with the reason someone buys, not just the hook", () => {
    const html = render({ plan: PLAN, creatives: CREATIVES });
    expect(html).toContain("Agency price, without the agency");
    expect(html).toContain("$3k/month for someone to run your Meta ads. Or $59.");
    expect(html).toContain("Why they buy");
    expect(html).toContain("got quoted a retainer they can&#x27;t stomach");
  });

  /**
   * ⚠️ THE MONITORING SECTION IS GONE, AND THIS TEST IS WHY IT SHOULD STAY GONE (owner call,
   * asked twice, and the agreed plan canvas carries no such section).
   *
   * It listed the checks Blot would run and promised "Checked every morning once live" while
   * monitoring was opt-in behind Settings and not one schedule existed across 43 plans. Blot
   * now creates the agent with the plan, and the agent explains itself where it lives: the
   * pill in the footer and its own modal. Saying it twice, once in a section frozen at build,
   * is how the two drift apart.
   */
  it("no longer carries a monitoring section, because the agent speaks for itself", () => {
    const text = prose(render({ plan: PLAN, creatives: CREATIVES }));
    expect(text).not.toContain("Monitoring plan");
    expect(text).not.toContain("Checked every morning");
    // The checks themselves went with it: they were derived at build and never updated.
    expect(text).not.toContain("Trips when");
  });

  it("drops a section rather than inventing content for it", () => {
    const html = render({ plan: PLAN, creatives: [] });
    expect(html).not.toContain("What we are testing");
    expect(html).toContain("Test the angles");
  });

  /**
   * ⚠️ A hand-built draft reaches this page the moment it has a budget, and a
   * hand-built draft is filled in one field at a time — so every section has to
   * survive a plan that has some of its parts and not others. Timeline was the
   * one ungated heading: with no flight length Roadmap drew nothing and the page
   * carried a heading with a gap under it, which reads as a section that failed
   * to load rather than one with nothing to say.
   */
  it("drops the Timeline too, rather than heading an empty gap", () => {
    const html = render({ plan: { plan_data: { daily_budget_cents: 10000, objective: "SALES" } } });
    expect(html).toContain("$100 a day");
    expect(html).not.toContain("What we check, and when");
  });

  it("has an honest empty state and survives a null plan", () => {
    expect(() => render({ plan: null })).not.toThrow();
    expect(render({ plan: { plan_data: { campaign_name: "Untitled" } } }))
      .toContain("has not worked out the plan");
    expect(render({ plan: null, loading: true })).toContain("Loading the campaign plan");
  });
});
