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
        { metric: "signup", unit: "rate_pct", low: 2, high: 8, display_name: "Signup rate", source: { cited_sources: [{}, {}] } },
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
    for (const heading of ["Campaign Plan", "Summary", "When you'll know", "Ad angles", "Benchmarks to watch for", "Monitoring plan"]) {
      expect(text, heading).toContain(heading);
    }
    expect(html).not.toMatch(/What good looks like|How it gets watched|The plan</);
    // None of the diagnostic register belongs on a plan page.
    expect(html).not.toMatch(/loses money on every result/i);
    expect(html).not.toMatch(/break-even cost per lead/i);
    expect(html).not.toMatch(/learning phase/i);
  });

  it("leads with the budget, the goal and what Meta chases", () => {
    const text = prose(render({ plan: PLAN, creatives: CREATIVES, product: { title: "Blot" } }));
    expect(text).toContain("30 days · $50 a day · $1,500 total · 1 ad angle");
    expect(text).toContain("Planned spend $1,500 over 30 days");
    expect(text).toContain("Bring in leads for Blot");
    expect(text).toContain("Lead signups");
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
    expect(text).toMatch(/What a lead really costs you 10 leads about day \d+/);
  });

  // Row one is Blot's projection (`projected_cpa_range_cents`). The rest are cited
  // ranges (`expected_bands`). The page labels which is which.
  it("does not pass its own projection off as a published benchmark", () => {
    const html = render({ plan: PLAN, creatives: CREATIVES });
    expect(html).toContain("Blot projects this at your budget");
    expect(html).toContain("2 sources");
    expect(html).toContain(">Blot<");
  });

  /**
   * ⚠️ THE BREAK-EVEN IS NOT A FOOTNOTE HERE ANY MORE. It used to ride as grey type under
   * this row ("has to stay under $11.06") — the number deciding whether the campaign can
   * work at all, below the fold, under a table. PlanGoal states it at the top of the page,
   * and this table keeps only what the INDUSTRY pays.
   */
  it("puts the affordable cost above the industry ranges, and says which way is better", () => {
    const text = prose(render({ plan: PLAN, creatives: CREATIVES }));
    expect(text).toContain("Cost per lead");
    expect(text).toContain("$64.81 to $141.98");
    expect(text).not.toContain("has to stay under");
    expect(text).toContain("A lead earns you $11.06");
    expect(text.indexOf("A lead earns you")).toBeLessThan(text.indexOf("Cost per lead"));
    expect(text).toMatch(/Share of viewers who click through .*0\.8% to 2\.0% Higher/);
    expect(text).toMatch(/Cost to show your ad 1,000 times .*Lower/);
    expect(text.indexOf("Cost per lead")).toBeLessThan(text.indexOf("Share of viewers who click"));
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
    // Cost per visit is what a traffic campaign is judged on, so it leads.
    expect(text.indexOf("Cost for one visit")).toBeLessThan(text.indexOf("Cost to show your ad"));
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
   * The page may not promise a watch nothing performs.
   *
   * ⚠️ IT DID, FOR THE LIFE OF THIS SECTION. The note read "Checked every morning once live"
   * while monitoring was opt-in behind Settings, and not one schedule had ever been created
   * across 43 plans, so the sentence was false on every plan that ever rendered it. Blot now
   * creates the agent with the plan, which is what earns the claim. So the assertion is on the
   * note that NAMES the agent and its control: an unattributed promise is the old bug.
   */
  it("lists the checks the daily monitor actually evaluates, delivery first", () => {
    const text = prose(render({ plan: PLAN, creatives: CREATIVES }));
    expect(text).toContain("Your Auto-agent checks these every morning once this campaign is live");
    expect(text).toContain("never changes anything without your approval");
    // The way to change or stop it, said here because this is where the promise is made.
    expect(text).toContain("under Auto-agent at the bottom of this page");
    // "Trips when" is the monitor's own sentence, threshold included.
    expect(text).toContain("above the $11.06 break-even");
    expect(text.indexOf("Stopped delivering")).toBeLessThan(text.indexOf("Above break-even"));
    expect(text).toContain("No leads");
  });

  /**
   * ⚠️ THESE WERE WRITTEN ON EVERY PLAN AND DRAWN ON NONE. `fix_before_launch` and `still_open`
   * are recorded at the strategy step, the prompt calls them "what they act on", and the
   * analyzer reads them back later to see what the campaign launched without. The owner could
   * not see a single one. This is the test that keeps them on the page.
   */
  it("shows what has to be fixed before launch, problem and fix together", () => {
    const withBlockers = {
      ...PLAN,
      plan_data: {
        ...PLAN.plan_data,
        commitment: {
          ...(PLAN.plan_data.commitment || {}),
          fix_before_launch: [
            { problem: "Your page loads in 4.4s on a phone.", fix: "Get it under 2.5s by cutting unused scripts." },
          ],
          still_open: [
            { missing: "How long a subscriber stays", changes: "It decides how much a signup can cost." },
          ],
        },
      },
    };
    const text = prose(render({ plan: withBlockers, creatives: CREATIVES }));
    expect(text).toContain("Fix before this can launch");
    expect(text).toContain("Your page loads in 4.4s on a phone.");
    expect(text).toContain("Get it under 2.5s by cutting unused scripts.");
    // The open question is a different ask and keeps its own heading.
    expect(text).toContain("What I still do not know");
    expect(text).toContain("How long a subscriber stays");
  });

  it("says nothing about blockers on a plan that has none", () => {
    // The good case, and it must not leave an empty heading behind.
    expect(prose(render({ plan: PLAN, creatives: CREATIVES }))).not.toContain("Fix before this can launch");
  });

  it("drops a section rather than inventing content for it", () => {
    const html = render({ plan: PLAN, creatives: [] });
    expect(html).not.toContain("Ad angles");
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
    expect(html).toContain("Summary");
    expect(html).not.toContain("Timeline");
  });

  it("has an honest empty state and survives a null plan", () => {
    expect(() => render({ plan: null })).not.toThrow();
    expect(render({ plan: { plan_data: { campaign_name: "Untitled" } } }))
      .toContain("has not worked out the plan");
    expect(render({ plan: null, loading: true })).toContain("Loading the campaign plan");
  });
});
