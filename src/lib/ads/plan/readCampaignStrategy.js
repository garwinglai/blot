/**
 * The campaign strategy, as an agency would hand it over: the budget, the
 * goal, the phases, who we are aiming at, the angles we are testing, the
 * benchmarks we are measured against, and how it gets watched. Every one of
 * those is already on plan_data or the cohort draft.
 *
 * Pure readers, so nothing on the page is invented.
 */

import { normalizeToBlotObjective } from "@/lib/ads/business/objectiveMapping";
import { deriveWatchConditions } from "@/lib/ads/plan/watchConditions";
import { readCommitment } from "@/lib/ads/plan/planCommitment";
import { readTestReach, readPhaseDetail } from "@/lib/ads/plan/readTestReach";
import {
  BENCHMARK_BETTER, BENCHMARK_PLAIN, CHECKPOINT_COPY, WATCH_CATEGORY_ORDER, WATCH_COPY,
} from "@/lib/ads/plan/planPageCopy";

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const positive = (v) => { const n = num(v); return n !== null && n > 0 ? n : null; };
const text = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);

/**
 * ⚠️ Keyed on the normalized objective, not the raw field. `plan_data.objective`
 * ("LEADS") and `plan_data.campaigns[0].objective` ("OUTCOME_LEADS") are two
 * spellings of one value on one row; keying on either alone blanks the Goal
 * line on some plans. normalizeToBlotObjective handles both spellings.
 */
const OBJECTIVE_GOAL = {
  SALES: "drive sales",
  LEADS: "bring in leads",
  TRAFFIC: "send traffic",
  AWARENESS: "build awareness",
  ENGAGEMENT: "drive engagement",
  APP_PROMOTION: "drive app installs",
};

/** What Meta is told to optimise for, in the owner's words rather than the API's. */
const EVENT_PLAIN = {
  PURCHASE: "completed purchases",
  LEAD: "lead signups",
  COMPLETE_REGISTRATION: "signups",
  ADD_TO_CART: "add to carts",
  INITIATED_CHECKOUT: "started checkouts",
  LANDING_PAGE_VIEW: "landing page views",
  LINK_CLICK: "link clicks",
  SUBSCRIBE: "paid subscriptions",
};

/** Awareness stated as a person in a situation, never as the ladder's label. */
const AWARENESS_PLAIN = {
  unaware: "people who do not yet know they have this problem",
  problem_aware: "people who feel the problem but do not know a solution like this exists",
  solution_aware: "people already looking for a solution like this and comparing the options",
  product_aware: "people who already know you and have not bought yet",
  most_aware: "people ready to buy, waiting on a reason to act now",
};

/**
 * What ONE result of this campaign is called, in the owner's words.
 *
 * ⚠️ Read off `result_basis`, never off a field name. The projected counts
 * live on `plan_level.sales_low` / `sales_high` even for a lead-gen campaign
 * (legacy per-sale wording over a per-result number), so trusting the key
 * would print "10 to 23 sales" on a lead plan.
 */
export function readResultNoun(planData) {
  const po = planData?.hypothesis?.projected_outcomes || {};
  const ue = planData?.hypothesis?.expected_unit_economics || {};
  const basis = text(po.result_basis) || text(ue.result_basis);
  if (basis === "lead") return "lead";
  if (basis === "install") return "install";
  return "sale";
}

/** The headline facts, the ones an owner checks first. */
export function readStrategyFacts(planData, product) {
  const objective = normalizeToBlotObjective(
    text(planData?.objective) || text(planData?.campaigns?.[0]?.objective),
  );
  const event = text(planData?.optimization_event)
    || text(planData?.campaigns?.[0]?.ad_sets?.[0]?.optimization_event);
  const po = planData?.hypothesis?.projected_outcomes || {};
  const dailyBudgetCents = positive(planData?.daily_budget_cents) ?? positive(planData?.budget_cents);
  const durationDays = positive(planData?.schedule?.duration_days);
  return {
    dailyBudgetCents,
    durationDays,
    // The projection's own total when it has one. Otherwise the budget run for the
    // length of the flight, which is what the plan commits to spending.
    totalSpendCents: positive(po.plan_level?.total_spend_cents)
      ?? (dailyBudgetCents && durationDays ? dailyBudgetCents * durationDays : null),
    objective,
    goal: OBJECTIVE_GOAL[objective] || null,
    productName: text(product?.title) || text(planData?.product_focus?.name),
    optimizationEvent: event,
    optimizationPlain: event ? (EVENT_PLAIN[event] || event.toLowerCase().replace(/_/g, " ")) : null,
    /**
     * ⚠️ `plan_level.sales_low` / `sales_high` DELIBERATELY DO NOT LEAVE THIS FUNCTION.
     * They were the panel's headline ("9 to 24 leads") while `commitment` said 15 and the
     * plan's own `duration_why` said "around 15". One question, three numbers, one page.
     * readPlanGoal derives the single figure from the spend and the goal on screen; the
     * projected range survives there as a spread, never as a rival headline.
     */
    resultNoun: readResultNoun(planData),
  };
}

/**
 * The roadmap, in phases.
 *
 * Phases are derived from the campaign's actual funded flight, never an
 * assumed arc — inventing a three-month roadmap over a two-week flight would
 * describe a campaign that doesn't exist. Boundaries come from
 * `game_plan.checkpoints`; the learning review ends the test phase, the
 * strategy decision ends the read phase.
 *
 * `checkpoints` are every day Blot committed to looking, in day order, each tagged
 * with the phase it falls in so the table can carry the phase colour.
 */
export function readRoadmap(planData) {
  const days = positive(planData?.schedule?.duration_days);
  if (!days) return null;

  const checkpoints = (Array.isArray(planData?.game_plan?.checkpoints) ? planData.game_plan.checkpoints : [])
    .filter((c) => positive(c?.day) && positive(c.day) <= days);
  const dayOf = (type) => checkpoints.find((c) => c.type === type)?.day || null;

  const learningRead = dayOf("learning_review") || Math.min(7, Math.round(days / 2));
  const decision = dayOf("strategy_decision") || days;
  const reach = readTestReach(planData);

  const phases = [
    {
      key: "test",
      from: 1,
      to: learningRead,
      title: "Test the angles",
      detail: "Every angle runs side by side on the same budget. Nothing is judged yet while Meta works out who responds.",
    },
    {
      key: "read",
      from: learningRead,
      to: decision,
      /**
       * ⚠️ THIS PHASE MAY NOT PROMISE A CUT THE DATA WILL NOT SUPPORT. Both lines were
       * hardcoded and printed on every plan: live plan 01c06d32 was told "Angles clearly
       * behind are stopped" at day 7 while its own numbers give 7 results per angle
       * against the 25 a call takes, putting the real decision 108 days out. readTestReach
       * is the one place that question is answered; see it before changing this.
       */
      title: reach && !reach.reachesCall ? "Read the cost" : "Read results and cut",
      detail: readPhaseDetail(reach),
    },
  ];

  if (decision < days) {
    phases.push({
      key: "scale",
      from: decision,
      to: days,
      title: reach && !reach.reachesCall ? "Decide what to keep" : "Back the winners",
      detail: reach && !reach.reachesCall
        ? "Whatever the cost per result has settled at decides whether this keeps running, runs wider, or stops."
        : "Budget steps up on what proved out while cost per result holds. New ads build on the winning angle.",
    });
  }

  const phaseAt = (day) => [...phases].reverse().find((p) => day >= p.from)?.key || phases[0].key;
  const readCheckpoints = [...checkpoints]
    .sort((a, b) => positive(a.day) - positive(b.day))
    .map((c) => {
      const copy = CHECKPOINT_COPY[c.type];
      return {
        key: `${c.day}-${c.type}`,
        day: positive(c.day),
        name: copy?.name || humanize(c.type) || "Checkpoint",
        check: copy?.check || plainSentence(c.description),
        phase: phaseAt(positive(c.day)),
      };
    });

  return { durationDays: days, phases, checkpoints: readCheckpoints };
}

const humanize = (key) => {
  const t = text(key);
  return t ? t[0].toUpperCase() + t.slice(1).replace(/_/g, " ") : null;
};

// Stored descriptions were written as notes ("Verify launch — pixel firing"), and the
// page bars em dashes, so an unmapped one is joined with a colon instead.
const plainSentence = (s) => {
  const t = text(s);
  return t ? t.replace(/\s*[—–]\s*/g, ": ") : null;
};

/** The angles actually being tested, off the cohort draft. */
export function readAngles(creatives) {
  const rows = Array.isArray(creatives) ? creatives : [];
  const seen = new Set();
  const out = [];
  for (const c of rows) {
    const label = text(c?.angle?.label);
    if (!label || seen.has(label)) continue;
    seen.add(label);
    out.push({
      label,
      hook: text(c?.angle?.hook),
      buyerReason: text(c?.angle?.buyer_reason),
      awareness: text(c?.angle?.awareness),
    });
  }
  return out;
}

/** Who the ads are written for, in plain words. Falls back to the angles' own stage. */
export function readAudience(planData, angles) {
  const stage = text(planData?.awareness)
    || text(planData?.awareness_level)
    || angles.map((a) => a.awareness).find(Boolean)
    || null;
  return stage ? { stage, plain: AWARENESS_PLAIN[stage] || null } : null;
}

/**
 * The industry standards this campaign is graded against.
 *
 * ⚠️ THE BREAK-EVEN LEFT THIS TABLE. It used to ride as a note under the cost-per-result
 * row — the number deciding whether the campaign can work at all, in small grey type
 * below the fold, while the top of the page headlined a lead count. PlanGoal states it
 * where the decision is made. What stays here is what the INDUSTRY pays, which is a
 * different question and reads fine as a table.
 */
/**
 * Which measures matter, per objective, in the order an operator asks them: what the
 * campaign is judged on first, then the funnel above it, then what the traffic costs.
 *
 * ⚠️ THIS WAS ONE FIXED LIST AND IT PUT THE WRONG NUMBERS ON THE PAGE. `expected_bands`
 * is a PRODUCT-level catalog (resolveExpectedBands caches it on the product, deliberately
 * objective-agnostic), so a traffic campaign for a SaaS carried *signup rate*, *return on
 * ad spend* and *customer lifetime value* — three things a campaign optimising for clicks
 * cannot produce. Live on plan 3d6b92ef. The catalog is right; choosing from it is this
 * function's job.
 *
 * Landing-page-view rate earns its place on TRAFFIC (where arriving IS the result) and
 * nowhere else, where it is a diagnostic rather than a target. Hook and hold rate are
 * video-only, so they appear only for AWARENESS, where watching is the point.
 */
const BENCHMARK_ORDER = {
  SALES: ["roas", "purchase", "atc", "click", "cpm", "cpc"],
  LEADS: ["signup", "signup_to_paid", "click", "cpm", "cpc"],
  TRAFFIC: ["cpc", "click", "lpv", "cpm", "frequency"],
  AWARENESS: ["cpm", "frequency", "hook", "hold_rate"],
  ENGAGEMENT: ["cpm", "click", "frequency"],
};
// An imported campaign can carry an objective we cannot place. Falling back to the
// conversion set shows something defensible rather than an empty section.
const BENCHMARK_FALLBACK = BENCHMARK_ORDER.SALES;

export function readBenchmarks(planData) {
  const h = planData?.hypothesis || {};
  const bands = Array.isArray(h.expected_bands) ? h.expected_bands : [];
  const byMetric = new Map(bands.map((b) => [b?.metric, b]));

  const objective = normalizeToBlotObjective(
    text(planData?.objective) || text(planData?.campaigns?.[0]?.objective),
  );
  const rows = (BENCHMARK_ORDER[objective] || BENCHMARK_FALLBACK)
    .map((m) => byMetric.get(m))
    .filter((b) => b && b.low != null && b.high != null)
    .map((b) => ({
      key: b.metric,
      label: BENCHMARK_PLAIN[b.metric] || text(b.display_name) || b.metric,
      low: b.low,
      high: b.high,
      unit: text(b.unit) || "count",
      better: BENCHMARK_BETTER[b.metric] || null,
      sourceCount: num(b.source?.cited_sources?.length) ?? num(b.data_volume?.sources),
    }));

  return {
    rows,
    resultNoun: readResultNoun(planData),
    projectedCostLowCents: positive(h.projected_outcomes?.projected_cpa_range_cents?.low),
    projectedCostHighCents: positive(h.projected_outcomes?.projected_cpa_range_cents?.high),
  };
}

/**
 * The standard this campaign is held to — the checks a read judges it against.
 *
 * ⚠️ THIS USED TO SAY "the conditions the daily monitor will actually fire on … the same
 * function `/api/cron/monitor-campaign-plans` evaluates". THAT CRON IS GONE (2026-09
 * cleanup) and nothing evaluates these deterministically today: `deriveWatchConditions`
 * is read for its PROSE — by this page, and by `seedLivingState` to give a fresh plan a
 * watch-list the first analysis can build on. The machine half (`evaluateWatchTriggers`)
 * has no caller; see the note on it before assuming a tripwire exists.
 *
 * So the original rule — THE PAGE MAY NOT PROMISE A WATCH THAT DOES NOT RUN — now lands
 * on the copy around the table rather than on this function: Monitoring.jsx says these are
 * the standard, not proof something is watching, because a campaign with no Scheduler agent
 * is one nobody is checking. Keep that true.
 *
 * It lives here rather than in the component because picking these fields off `plan_data`
 * is plan-shape knowledge, and every other reader on this page keeps that in one file.
 * A missing input costs the section, never the page.
 */
export function readWatchConditions(planData) {
  if (!planData) return [];
  const h = planData.hypothesis || {};
  const mid = h.projected_outcomes?.projected_cpa_range_cents?.mid ?? null;
  try {
    return deriveWatchConditions({
      objective: planData.objective || planData.campaigns?.[0]?.objective || null,
      breakEvenCpaCents: h.expected_unit_economics?.break_even_per_result_cents ?? null,
      // The bar when nobody has priced a result — see conversionConditions.
      goalCostPerResultCents:
        readCommitment(planData)?.goal_cost_per_result_cents
        ?? planData.strategy?.goal_cost_per_result_cents
        ?? null,
      expectedCostPerResultCents: mid,
      projectedCpaCents: mid,
      dailyBudgetCents: planData.daily_budget_cents ?? null,
      durationDays: planData.schedule?.duration_days ?? null,
    }) || [];
  } catch {
    return [];
  }
}

/**
 * The monitoring plan as table rows: a short name, what trips it, and what Blot
 * recommends when it does, delivery problems first.
 *
 * "Trips when" is the condition's own `watch` string, never a rewrite, because it
 * carries the plan's real thresholds (the break-even, the projected cost) and is the
 * sentence the daily monitor fires on.
 */
export function readMonitoringPlan(planData) {
  const noun = readResultNoun(planData);
  const rank = (c) => {
    const i = WATCH_CATEGORY_ORDER.indexOf(c);
    return i === -1 ? WATCH_CATEGORY_ORDER.length : i;
  };
  return readWatchConditions(planData)
    .filter((c) => text(c?.watch) && text(c?.decision))
    .map((c) => {
      const copy = WATCH_COPY[c.key] || {};
      return {
        key: c.key || c.watch,
        name: c.key === "no_conversions" ? `No ${noun}s` : copy.name || text(c.watch),
        category: copy.category || "schedule",
        trips: `${capFirst(c.watch)}.`,
        recommends: copy.recommends || `${capFirst(c.decision)}.`,
      };
    })
    .sort((a, b) => rank(a.category) - rank(b.category));
}

const capFirst = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** True when there is enough of a plan on this row to render a strategy at all. */
export function hasStrategy(planData) {
  if (!planData) return false;
  return !!(readStrategyFacts(planData, null).dailyBudgetCents || readRoadmap(planData));
}
