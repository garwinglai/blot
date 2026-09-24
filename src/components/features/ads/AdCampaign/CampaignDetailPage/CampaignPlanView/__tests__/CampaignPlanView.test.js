/**
 * The Campaign Plan page.
 *
 * Six sections and nothing else: what Blot plans to do, the goal, what it is testing, what it
 * projects, the gameplan, and what to fix. The fixture is taken from live plan 5e859abc, not
 * written to suit the renderer.
 *
 * Renders with `react-dom/server` (no jsdom here). JSX is `createElement` because the runner
 * only transforms `.test.js` as plain JS.
 */
import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import CampaignPlanView from "../CampaignPlanView";

const PLAN = {
  plan_data: {
    objective: "LEADS",
    optimization_event: "LEAD",
    daily_budget_cents: 5000,
    schedule: { duration_days: 30 },
    commitment: {
      goal_cost_per_result_cents: 9412,
      goal_cost_basis: "category_estimate",
      goal_cost_why: "No past campaign on this account produced enough results to average, so the goal rests on the category benchmark for a SaaS signup.",
      duration_why: "At $50/day the budget brings in roughly 3.7 signups a week, so 30 days gathers around 15 signups.",
      duration_days: 30,
      expected_results_over_window: 15,
      test: { compares: "angles", sides_compared: 2, results_to_call: 25, results_per_side_expected: 7 },
      watch_plan: [
        { stretch: "First 48 hours", watch: "That all three ads got approved, are spending, and the trial signups are firing to the pixel" },
        { stretch: "First week", watch: "Cost per signup against the $94 goal, and click rate by angle" },
        { stretch: "Week two to four", watch: "Which angle is producing signups at the lowest cost as results accumulate" },
      ],
      fix_before_launch: [
        { problem: "Your landing page takes 7.2s to load on a phone.", fix: "Cut the unused JavaScript loading on arrival." },
      ],
      still_open: [
        { missing: "How long a subscriber stays", changes: "It sets what a signup is really worth." },
      ],
    },
    hypothesis: {
      // Real bands: impressions are a COUNT, everything under them a RATE.
      expected_bands: [
        { metric: "impression", kind: "stage", unit: "count", low: 53571, point: 83333, high: 125000, display_name: "Impressions" },
        { metric: "click", kind: "stage", unit: "rate_pct", low: 0.8, point: 1.2, high: 2, display_name: "Click-through rate" },
        { metric: "lpv", kind: "stage", unit: "rate_pct", low: 60, point: 70, high: 80, display_name: "Landing page view rate" },
        { metric: "signup", kind: "stage", unit: "rate_pct", low: 2, point: 4, high: 8, display_name: "Signup rate" },
      ],
      projected_outcomes: {
        result_basis: "lead",
        projected_cpa_range_cents: { low: 6050, mid: 9412, high: 15126 },
        plan_level: { total_spend_cents: 150000, sales_low: 9, sales_high: 24 },
      },
      expected_unit_economics: { result_basis: "lead" },
    },
  },
};

const CREATIVES = [
  { angle: { label: "The ad budget they have already wasted", hook: "$3k a month for someone to run your ads.", buyer_reason: "They looked at agencies.", awareness: "solution_aware" } },
  { angle: { label: "The ad budget they have already wasted", hook: "A second ad on the same argument.", buyer_reason: "Same reason.", awareness: "solution_aware" } },
  { angle: { label: "Scale-and-kill calls made for them", hook: "No agency bill.", buyer_reason: "Time poor.", awareness: "solution_aware" } },
];

const render = (props) => renderToStaticMarkup(h(CampaignPlanView, props));
const prose = (html) => html.replace(/&[#\w]+;/g, "'").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
const full = { plan: PLAN, creatives: CREATIVES, product: { title: "Blot" } };

describe("the Campaign Plan page", () => {
  it("carries the six sections and nothing else", () => {
    const text = prose(render(full));
    for (const heading of ["Goal", "Angles to test", "Projected results", "Gameplan", "Recommendations"]) {
      expect(text, heading).toContain(heading);
    }
    /**
     * ⚠️ NINE BLOCKS WERE REMOVED AND NONE MAY COME BACK WITHOUT REPLACING ONE. Each was
     * defensible alone; together they made a dossier out of a plan. Owner's scope, 2026-09-23.
     */
    for (const gone of [
      "Summary", "What we are watching", "When you'll know", "Benchmarks",
      "What this product has done before", "Worth knowing before you launch",
      "Fix before this can launch", "What I still do not know",
    ]) {
      expect(text, gone).not.toContain(gone);
    }
  });

  it("says what it brings, what it costs and how long, in one line", () => {
    const text = prose(render(full));
    // The product already names the page, so the goal line does not repeat it.
    expect(text).toContain("Bring in leads · $50 a day · 30 days · $1,500 total · starts when you launch");
    expect(text).toContain("Blot");
  });

  /**
   * ⚠️ DATES ARE NOT INVENTED. The schema has `schedule.start_date`/`end_date` and some plans
   * set them, but a plan that has not been pushed carries only a duration — so the line says
   * when it starts rather than stamping today's date on a campaign nobody launched.
   */
  it("uses real dates when the plan has them, and says ongoing with no end", () => {
    const dated = { plan_data: { ...PLAN.plan_data, schedule: { start_date: "2026-10-01", duration_days: null } } };
    const text = prose(render({ ...full, plan: dated }));
    expect(text).toContain("starts");
    expect(text).not.toContain("starts when you launch");
    expect(text).toContain("ongoing");
  });

  /**
   * ⚠️ ONE FACT, ONCE. A separate budget card above this section said "$50 a day for 30 days is
   * $1,500", "roughly 15 leads" and "about 3.7 leads a week", then the Goal said $94.12 and a
   * per-week figure again — three statements of one fact in three type sizes, and the two
   * per-week numbers disagreed (3.5 against 3.7) because one divided a rounded total back out.
   */
  it("states each figure once, and the per-week pace agrees with itself", () => {
    const text = prose(render(full));
    expect(text.match(/\$94\.12/g)).toHaveLength(1);
    // Whitespace-tolerant: prose() leaves a space where each </strong> was.
    expect(text).toMatch(/about 3\.7 leads a week\s*, and 15 leads over the 30 days/);
    // The card and its grey restatement are gone.
    expect(text).not.toContain("$50 a day for 30 days is $1,500");
    expect(text).not.toContain("30 days brings in roughly");
    expect(text).not.toMatch(/3\.5 leads a week/);
  });

  /**
   * ⚠️ THE GOAL IS THE OBJECTIVE, NOT A COST PER RESULT. It used to open on break-even and
   * profit per sale, which is the funding question rather than the what-will-Blot-do question.
   */
  it("states the objective, leads with the industry number, and says what Blot will do", () => {
    const text = prose(render(full));
    expect(text).toContain("Bring in as many leads as $50 a day can buy");
    expect(text).toContain("The industry sees about $94.12 for one lead");
    expect(text).toContain("test 2 angles against each other on the same budget");
    /**
     * ⚠️ NO CLAIM ABOUT MOVING BUDGET. Under campaign budget optimisation Meta shifts spend
     * between ad sets on its own, so "put the money behind whichever brings leads cheaper" was
     * Blot taking credit for work it does not do.
     */
    expect(text).not.toContain("put the money behind");
    // The profit flow is gone with it.
    expect(text).not.toContain("break-even");
    expect(text).not.toContain("Your profit, after ads");
  });

  it("lists the angles and their ad counts, and nothing else about them", () => {
    const text = prose(render(full));
    expect(text).toContain("Angle 1");
    expect(text).toContain("The ad budget they have already wasted");
    expect(text).toContain("2 ads");
    expect(text).toContain("1 ad");
    // The hook and the buyer reason left the table.
    expect(text).not.toContain("$3k a month for someone to run your ads");
    expect(text).not.toContain("They looked at agencies");
  });

  /**
   * ⚠️ THE COLUMN HAS TO ADD UP ON SCREEN. 83,333 views at 1.2% is 1,000 clicks; 70% of those
   * is 700 arrivals; and 15 of 700 is 2.1%. The last rate is DERIVED from the commitment's own
   * result count rather than quoted from the 4% band, because the band's product is 28 and the
   * plan promises 15 — see readPlanFunnel.
   */
  it("draws the funnel so every step produces the one under it", () => {
    const text = prose(render(full));
    expect(text).toContain("83,333");
    expect(text).toContain("1,000");
    expect(text).toContain("700");
    expect(text).toMatch(/1\.2% of impressions/);
    expect(text).toMatch(/70% of clicks/);
    expect(text).toMatch(/2\.1% of landing page views/);
    expect(text).not.toContain("4% of landing page views");
    /**
     * ⚠️ META'S OWN ROW NAMES, FROM THE SAME `OBJECTIVE_PROFILES` THE ANALYSIS USES. The plan's
     * projection and the report's actuals are the same four questions before and after the
     * spend, so they have to be comparable by eye rather than renamed between the two.
     */
    for (const label of ["Impressions", "Clicks", "Landing page views", "Leads"]) {
      expect(text, label).toContain(label);
    }
    expect(text).not.toContain("See your ad");
    expect(text).not.toContain("Reach your page");
  });

  it("gives the gameplan as Blot's own stretches, promising no day", () => {
    const text = prose(render(full));
    expect(text).toContain("First 48 hours");
    expect(text).toContain("First week");
    expect(text).toContain("Week two to four");
    expect(text).toContain("Cost per signup against the $94 goal");
    expect(text).not.toMatch(/\bDay 7\b/);
    expect(text).not.toMatch(/\bDay 14\b/);
  });

  it("puts the fixes and the open questions in one list, labelled", () => {
    const text = prose(render(full));
    expect(text).toContain("Fix");
    expect(text).toContain("Cut the unused JavaScript loading on arrival");
    expect(text).toContain("Tell Blot");
    expect(text).toContain("How long a subscriber stays");
  });

  /**
   * ⚠️ THE BUDGET LINE IS A CONSEQUENCE, NOT A COMPLIMENT. It read "Enough to learn from" on a
   * plan that will spend its whole window learning-limited. Owner's instruction, 2026-09-23:
   * say the truth for a low budget, a medium one and a big one.
   */
  describe("the budget truth", () => {
    const at = (daily, adSets = 1) => prose(render({ ...full, plan: { plan_data: {
      ...PLAN.plan_data,
      daily_budget_cents: daily,
      campaigns: [{ ad_sets: Array.from({ length: adSets }, (_, i) => ({ meta_adset_id: `as${i}` })) }],
    } } }));

    it("names the cost of being under the bar, and what the run still buys", () => {
      const text = at(5000);
      expect(text).toContain("Learning limited");
      expect(text).toContain("is under the 50 an ad set needs to leave learning");
      expect(text).toContain("costs will run higher");
      // Both halves: the cost of it, and what it is still worth.
      expect(text).toContain("still enough to learn what a lead really costs you");
      expect(text).toContain("trains your pixel");
    });

    /** The bar is per AD SET, so splitting the same results across two halves the pace. */
    it("divides the pace by the ad sets, because learning is an ad set state", () => {
      expect(at(5000, 2)).toContain("per ad set");
      expect(at(5000, 1)).not.toContain("per ad set");
    });

    it("says so plainly when the budget clears the bar", () => {
      const text = at(700000);
      expect(text).toContain("Clears learning");
      expect(text).toContain("delivery settles");
      expect(text).not.toContain("costs will run higher");
    });

    /**
     * ⚠️ `expected_results_over_window` IS THE PLAN'S PROMISE AND IT WINS over anything derived
     * from the budget, which is right everywhere else on this page — so a fixture testing a
     * budget too thin to read has to drop the promise rather than contradict it.
     */
    it("refuses to promise a verdict the run cannot produce", () => {
      const thin = { plan_data: {
        ...PLAN.plan_data,
        daily_budget_cents: 200,
        commitment: { ...PLAN.plan_data.commitment, expected_results_over_window: null },
        hypothesis: {
          ...PLAN.plan_data.hypothesis,
          projected_outcomes: { ...PLAN.plan_data.hypothesis.projected_outcomes, plan_level: { total_spend_cents: 6000 } },
        },
      } };
      const text = prose(render({ ...full, plan: thin }));
      expect(text).toContain("Too thin to read");
      expect(text).toContain("expect no verdict from this run");
    });
  });

  it("carries no em dash or semicolon in its prose", () => {
    const text = prose(render(full));
    expect(text).not.toMatch(/—|;/);
  });

  it("has an honest empty state and survives a null plan", () => {
    expect(() => render({ plan: null })).not.toThrow();
    expect(render({ plan: { plan_data: { campaign_name: "Untitled" } } })).toContain("has not worked out the plan");
    expect(render({ plan: null, loading: true })).toContain("Loading the campaign plan");
  });

  it("drops a section rather than inventing content for it", () => {
    const bare = { plan_data: { daily_budget_cents: 10000, objective: "LEADS", schedule: { duration_days: 14 } } };
    const text = prose(render({ plan: bare, creatives: [] }));
    expect(text).not.toContain("Angles to test");
    expect(text).toContain("$100 a day");
  });
});
