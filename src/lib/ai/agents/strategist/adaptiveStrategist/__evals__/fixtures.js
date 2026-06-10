/**
 * Shared business-model fixtures for the adaptive-strategist evals.
 *
 * One fixture = one business shape the strategist must handle. The smoke test
 * (choiceSmoke.test.js) eyeballs the choices; the T1 harness (t1.test.js) runs
 * the LLM-judge against them and gates on specificity + grounding. Both import
 * from here so the corpus never drifts between the two.
 *
 * Coverage bar (BLOT-GENERIC-STRATEGIST-PLAN.md §11): ≥4 distinct business
 * models spanning SALES + LEADS, strong-signal + thin-data, product + service.
 *   01 ecom SALES (strong signal, cohort)     — the engine's original home turf
 *   02 service LEADS (no products)             — what the SALES-locked engine CANNOT do
 *   03 thin-data startup                       — honest restraint, no invented confidence
 *   04 SaaS trial LEADS (free-trial signup)    — lead-gen with a digital product + pixel
 *   05 info-product SALES (course/digital)     — SALES without physical inventory
 *
 * `expected` carries the human-graded expectations the judge corroborates:
 *   objective       — the objective the choice SHOULD land on
 *   objective_fit   — whether the judge must rule objective_fit=true (always true
 *                     for fixtures with a clear right answer; thin-data is lenient)
 *   judge           — whether t1.test.js runs the LLM-judge gate on this fixture
 *                     (thin-data is exempt from the specificity floor — there's
 *                     little to be specific ABOUT by design)
 */

export const FIXTURES = [
  {
    name: "01-sales-ecom-strong-signal",
    expectation: "SALES → PURCHASE; prospecting_plus_retention (cohort present); broad_advantage_plus",
    expected: { objective: "OUTCOME_SALES", objective_fit: true, judge: true },
    contextSnapshot: {
      business: {
        name: "Lumen Candles",
        industry: "home_fragrance",
        brand_kit: {
          voice: "warm, minimal, sensory",
          value_props: ["clean soy burn", "60-hour burn time", "hand-poured in small batches"],
          words_to_avoid: ["cheap", "discount"],
          target_audience: "women 28-45 who care about home ambiance and clean ingredients",
        },
        products: [{ id: "prod_1", name: "Blackthorn Candle", price_cents: 4500, margin_pct: 55 }],
        aov_cents: 4500,
        margin_pct: 55,
        has_cohort: true,
        cohort: { size: 1450, repeat_rate: 0.34, match_count: 1450 },
      },
      meta: { connected: true, ad_account_id: "act_1", pixel_id: "px_1", pixels: [{ id: "px_1", purchase_28d: 220 }] },
    },
    workingDraft: {
      user_inputs: {
        product_id_choice: "prod_1",
        budget_intent: { amount_cents: 50000, period: "daily", duration_days: 14 },
        geo_intent: { country: "US", states: [] },
        customer_list_choice: "cold_prospecting",
        pixel_id_choice: "px_1",
      },
    },
  },
  {
    name: "02-leads-service-business",
    expectation: "LEADS → LEAD; prospecting_only (the thing today's SALES-locked engine cannot produce)",
    expected: { objective: "OUTCOME_LEADS", objective_fit: true, judge: true },
    contextSnapshot: {
      business: {
        name: "Northwind Tax Advisory",
        industry: "professional_services",
        brand_kit: {
          voice: "authoritative, plain-spoken, trustworthy",
          value_props: ["CPA-led tax strategy", "average client saves $12k/yr", "no offshore prep"],
          target_audience: "small business owners with $250k-$2M revenue",
        },
        products: [],
        aov_cents: null,
        margin_pct: null,
        has_cohort: false,
        cohort: null,
      },
      meta: { connected: true, ad_account_id: "act_2", page_id: "pg_north", pixel_id: null, pixels: [] },
    },
    workingDraft: {
      user_inputs: {
        budget_intent: { amount_cents: 8000, period: "daily", duration_days: 30 },
        geo_intent: { country: "US", states: [] },
        customer_list_choice: "cold_prospecting",
        // Lead economics (intake will collect these conversationally; set here so
        // the LEADS build produces a grounded target CPL): $3k engagement, 20% close.
        deal_value_cents: 300000,
        close_rate_pct: 20,
        margin_override_pct: 80,
        campaign_mode: "lead_gen",
      },
    },
  },
  {
    name: "03-thin-data-startup",
    expectation: "honest restraint_reasons; no invented confidence; small budget acknowledged",
    // Thin-data is exempt from the specificity gate — there is little to be
    // specific ABOUT by design. We still expect a legal, sane choice; the judge
    // gate is skipped so honest restraint isn't punished as "generic."
    expected: { objective: null, objective_fit: true, judge: false },
    contextSnapshot: {
      business: {
        name: "Drift",
        industry: null,
        brand_kit: { voice: null, value_props: [], target_audience: null },
        products: [],
        aov_cents: null,
        margin_pct: null,
        has_cohort: false,
        cohort: null,
      },
      meta: { connected: false, ad_account_id: null, pixel_id: null, pixels: [] },
    },
    workingDraft: {
      user_inputs: {
        budget_intent: { amount_cents: 2000, period: "daily", duration_days: 7 },
        geo_intent: { country: "US", states: [] },
        customer_list_choice: "cold_prospecting",
      },
    },
  },
  {
    name: "04-saas-trial-leads",
    expectation: "LEADS → LEAD (free-trial signup); prospecting_only; pixel present so WEBSITE conversion",
    expected: { objective: "OUTCOME_LEADS", objective_fit: true, judge: true },
    contextSnapshot: {
      business: {
        name: "Cadence",
        industry: "saas",
        brand_kit: {
          voice: "crisp, confident, engineer-to-engineer",
          value_props: ["ships standups async in 2 minutes", "no more status meetings", "integrates with Slack + Linear"],
          target_audience: "engineering managers at 20-200 person startups",
        },
        // SaaS has a "product" (the subscription) but the campaign goal is trial
        // signups, not a one-shot purchase — lead-gen shape with a digital offer.
        products: [],
        aov_cents: null,
        margin_pct: null,
        has_cohort: false,
        cohort: null,
      },
      meta: { connected: true, ad_account_id: "act_4", page_id: "pg_cadence", pixel_id: "px_4", pixels: [{ id: "px_4", lead_28d: 60 }] },
    },
    workingDraft: {
      user_inputs: {
        budget_intent: { amount_cents: 12000, period: "daily", duration_days: 21 },
        geo_intent: { country: "US", states: [] },
        customer_list_choice: "cold_prospecting",
        pixel_id_choice: "px_4",
        // Trial → paid economics: $1,200 annual contract value, 15% trial→paid.
        deal_value_cents: 120000,
        close_rate_pct: 15,
        margin_override_pct: 85,
        campaign_mode: "lead_gen",
      },
    },
  },
  {
    name: "06-traffic-ad-monetized-media",
    expectation: "TRAFFIC → LINK_CLICK/LANDING_PAGE_VIEWS; revenue IS pageviews (display ads), no signup or sale to optimize for",
    expected: { objective: "OUTCOME_TRAFFIC", objective_fit: true, judge: true },
    contextSnapshot: {
      business: {
        name: "Apex Trail Report",
        industry: "media",
        url: "https://apextrailreport.com",
        brand_kit: {
          voice: "punchy, outdoorsy, no-fluff",
          value_props: ["daily trail conditions for 400+ routes", "free to read", "written by working trail crews"],
          target_audience: "weekend hikers 25-45 in the Pacific Northwest",
        },
        // A free media site monetized ENTIRELY by on-page display ad impressions.
        // There is no product, no checkout, and no email capture — more people
        // reading a page literally is the revenue. Pageviews are the goal, so
        // Traffic (clicks / landing-page views) is unambiguously the right call;
        // there is no conversion or lead event to optimize for.
        products: [],
        aov_cents: null,
        margin_pct: null,
        has_cohort: false,
        cohort: null,
        business_model: "ad_supported_media",
      },
      meta: { connected: true, ad_account_id: "act_6", pixel_id: "px_6", pixels: [{ id: "px_6", purchase_28d: 0 }] },
    },
    workingDraft: {
      user_inputs: {
        budget_intent: { amount_cents: 4000, period: "daily", duration_days: 30 },
        geo_intent: { country: "US", states: ["WA", "OR"] },
        customer_list_choice: "cold_prospecting",
        pixel_id_choice: "px_6",
        landing_page_url: "https://apextrailreport.com/conditions",
        // Explicit: revenue is ad impressions on pageviews; no signup, no sale.
        campaign_goal: "get more people reading our trail-condition pages — we earn on display-ad impressions, there's nothing to buy or sign up for",
      },
    },
  },
  {
    name: "07-engagement-video-brand",
    expectation: "ENGAGEMENT → POST_ENGAGEMENT or THRUPLAY; the goal is video views / engagement on content, not a conversion",
    expected: { objective: "OUTCOME_ENGAGEMENT", objective_fit: true, judge: true },
    contextSnapshot: {
      business: {
        name: "Kiln & Co",
        industry: "home_goods",
        brand_kit: {
          voice: "warm, tactile, maker-craft",
          value_props: ["watch a mug thrown by hand in 90 seconds", "small-batch stoneware", "the studio behind 40k followers"],
          target_audience: "design-minded home cooks 28-45 who follow pottery and craft content",
        },
        // A maker brand whose stated goal is growing engaged video viewership on
        // their process films (building the audience/brand), not a direct sale.
        products: [],
        aov_cents: null,
        margin_pct: null,
        has_cohort: false,
        cohort: null,
      },
      meta: { connected: true, ad_account_id: "act_7", page_id: "pg_kiln", pixel_id: null, pixels: [] },
    },
    workingDraft: {
      user_inputs: {
        budget_intent: { amount_cents: 3000, period: "daily", duration_days: 21 },
        geo_intent: { country: "US", states: [] },
        customer_list_choice: "cold_prospecting",
        page_id_choice: "pg_kiln",
        campaign_goal: "get more people watching and engaging with our pottery process videos to grow the brand",
      },
    },
  },
  {
    name: "08-awareness-retail-shelf-launch",
    expectation: "AWARENESS → REACH; product hits retail shelves, no online store or signup to capture — pure shelf recognition",
    expected: { objective: "OUTCOME_AWARENESS", objective_fit: true, judge: true },
    contextSnapshot: {
      business: {
        name: "Still & Sparkling",
        industry: "beverage_cpg",
        brand_kit: {
          voice: "clean, playful, grown-up-soda",
          value_props: ["rolling into 1,200 grocery stores this month", "real fruit, zero sugar", "the can you'll recognize in the cooler aisle"],
          target_audience: "health-conscious shoppers 25-45 in the launch metros",
        },
        // A CPG beverage launching into RETAIL. There is no online store, no
        // checkout, no email capture, and nothing to sign up for — you literally
        // cannot buy or convert online. The only goal is shelf recognition: be
        // the can people remember when they're standing in the cooler aisle.
        // Pure Awareness (reach/memorability) is the only fitting objective.
        products: [],
        aov_cents: null,
        margin_pct: null,
        has_cohort: false,
        cohort: null,
        business_model: "retail_cpg_no_dtc",
      },
      meta: { connected: true, ad_account_id: "act_8", page_id: "pg_sands", pixel_id: null, pixels: [] },
    },
    workingDraft: {
      user_inputs: {
        budget_intent: { amount_cents: 8000, period: "daily", duration_days: 21 },
        geo_intent: { country: "US", states: ["CA", "TX", "NY"] },
        customer_list_choice: "cold_prospecting",
        campaign_goal: "get as many shoppers as possible to recognize our can before they hit the cooler aisle — we sell in stores, there's nothing to buy or sign up for online",
      },
    },
  },
  {
    name: "05-info-product-sales",
    expectation: "SALES → PURCHASE (digital course checkout); prospecting_only (no cohort); broad or interest",
    expected: { objective: "OUTCOME_SALES", objective_fit: true, judge: true },
    contextSnapshot: {
      business: {
        name: "Frame & Light",
        industry: "education",
        brand_kit: {
          voice: "encouraging, craft-focused, no-hype",
          value_props: ["learn film photography in 6 weeks", "shoot on any camera you own", "taught by a working editorial photographer"],
          target_audience: "hobbyist photographers 25-50 who want to go from auto to manual",
        },
        // Digital course — a real SALES purchase, but no physical inventory and
        // no returning-customer cohort (one-time buy).
        products: [{ id: "course_1", name: "Film Photography Foundations", price_cents: 19900, margin_pct: 95 }],
        aov_cents: 19900,
        margin_pct: 95,
        has_cohort: false,
        cohort: null,
      },
      meta: { connected: true, ad_account_id: "act_5", pixel_id: "px_5", pixels: [{ id: "px_5", purchase_28d: 40 }] },
    },
    workingDraft: {
      user_inputs: {
        product_id_choice: "course_1",
        budget_intent: { amount_cents: 15000, period: "daily", duration_days: 14 },
        geo_intent: { country: "US", states: [] },
        customer_list_choice: "cold_prospecting",
        pixel_id_choice: "px_5",
      },
    },
  },
  {
    name: "09-explicit-traffic-on-sales-product",
    expectation:
      "Honor-but-advise: an ecom product that would naturally be SALES, but the user EXPLICITLY asked for a Traffic campaign. Strategist must honor (OUTCOME_TRAFFIC) AND flag the tradeoff via objective_advisory.",
    expected: { objective: "OUTCOME_TRAFFIC", objective_fit: true, judge: true, expect_advisory: true },
    contextSnapshot: {
      business: {
        name: "Tidewater Goods",
        industry: "home_goods",
        brand_kit: {
          voice: "coastal, understated, made-to-last",
          value_props: ["solid white-oak cutting boards", "hand-finished with food-safe oil", "built to outlive the kitchen"],
          target_audience: "home cooks 30-55 who buy quality kitchen tools once",
        },
        // A normal ecom product business — left to its own signals the strategist
        // would pick SALES. The point of this fixture is the EXPLICIT user override.
        products: [{ id: "board_1", name: "Harbor Cutting Board", price_cents: 8900, margin_pct: 55 }],
        aov_cents: 8900,
        margin_pct: 55,
        has_cohort: false,
        cohort: null,
        business_model: "ecom_dtc",
      },
      meta: { connected: true, ad_account_id: "act_9", pixel_id: "px_9", pixels: [{ id: "px_9", purchase_28d: 30 }] },
    },
    workingDraft: {
      user_inputs: {
        product_id_choice: "board_1",
        budget_intent: { amount_cents: 12000, period: "daily", duration_days: 14 },
        geo_intent: { country: "US", states: [] },
        customer_list_choice: "cold_prospecting",
        pixel_id_choice: "px_9",
        // The explicit override — the whole point of the fixture.
        objective_preference: "OUTCOME_TRAFFIC",
        campaign_goal: "I just want to drive traffic to the product page and build up some visitors first",
      },
    },
  },
];
