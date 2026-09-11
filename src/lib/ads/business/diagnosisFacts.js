/**
 * The facts behind the diagnosis, assembled deterministically.
 *
 * ## Why this is a pure module and not part of the tool
 *
 * Two reasons, and the second is the important one.
 *
 * It is testable without a Supabase double. But more than that: it lets a contract
 * test run THIS function and feed its literal output straight into
 * renderDiagnosisStateBlock. That matters because of how the awareness feature died —
 * a test hand-fed the READER a key (`awareness_level`) that no writer ever produced,
 * stayed green for months, and the feature was dead the whole time. A test that
 * invents the shape it is testing proves only that it can invent a shape.
 *
 * ## ⚠️ `must_not_claim` IS COMPUTED FROM ACTUAL NULLS, NOT WRITTEN BY HAND
 *
 * A refusal list authored in a prompt is a guess about what is missing. This one is
 * derived from what the database actually returned this turn, for this product, which
 * means it is right on accounts whose data looks nothing like the dogfood account's.
 * The alternative is Blot confidently mining reviews for a product with zero reviews —
 * which is exactly what the planning prompt instructs it to do today, on 13 of 13
 * products where `review_summary` is empty.
 */

import { calculateBreakEvenCPA, recommendedLearningDailyCents } from "./mathHelpers";
import { selectPastEvidence } from "./pastEvidence";
import { formatMoney } from "@/lib/utils/money";
import { ageInWords } from "@/lib/utils/ageInWords";

/**
 * Chrome's own thresholds, so the verdict is Google's rather than one we invented.
 * Same numbers pageAnalysisBrief's speedLine uses — deliberately duplicated rather
 * than exported from there, because that module pulls in the whole audit brief.
 */
function speedLabel(speed) {
  const lcpOf = (r) => r?.field?.largest_contentful_paint_ms ?? r?.lab?.largest_contentful_paint_ms ?? null;
  // The PAID reading is the verdict: every page here is one somebody pays to reach.
  const paid = lcpOf(speed?.paid) ?? lcpOf(speed?.direct);
  if (paid == null) return null;
  const secs = (paid / 1000).toFixed(1);
  const verdict = paid <= 2500 ? "well" : paid <= 4000 ? "slowly" : "badly";
  return `${verdict} (${secs}s to draw the main content on a phone, from an ad)`;
}

/**
 * How many days of spend before this test says anything.
 *
 * ⚠️ THE HONEST ANSWER TO "HOW LONG DO WE TEST", which is otherwise answered with a
 * reflex 14. Meta needs ~50 optimization events per ad set per 7 days to leave the
 * learning phase, so the floor is arithmetic, not a convention.
 */
function daysToRead({ dailyBudgetCents, projectedCpaCents }) {
  if (!(dailyBudgetCents > 0) || !(projectedCpaCents > 0)) return null;
  const perDay = dailyBudgetCents / projectedCpaCents;
  if (!(perDay > 0)) return null;
  const days = Math.ceil(50 / perDay);
  if (!Number.isFinite(days) || days <= 0) return null;
  return days > 60 ? "more than 60 days at this budget, which means it never reads cleanly" : `about ${days} days`;
}

function pageFacts(audit, { auditCreatedAt, nowIso }) {
  if (!audit || audit.status !== "ok") {
    return { ok: false, url: audit?.url || null, error: audit?.error || null };
  }
  return {
    ok: true,
    url: audit.url || null,
    page_type: audit.page_type || null,
    verdict: audit.verdict || null,
    summary: audit.summary || null,
    // Ranked worst-money-first by the audit itself, so the top one IS the lede.
    top_findings: (audit.findings || []).slice(0, 3).map((f) => f?.issue).filter(Boolean),
    speed_label: speedLabel(audit.speed),
    age_words: auditCreatedAt ? ageInWords(auditCreatedAt, nowIso) : null,
  };
}

function moneyFacts({ pin, product, dailyBudgetCents, currency }) {
  const money = {};
  const m = (cents) => (cents > 0 ? formatMoney(cents, currency) : null);

  if (product?.price_cents > 0) money.price_display = m(product.price_cents);
  if (Number.isFinite(product?.margin_percent)) money.margin_pct = product.margin_percent;

  // Break-even keys on AOV, not unit price — the value side of the trade.
  const aov = product?.aov_cents > 0 ? product.aov_cents : null;
  if (aov && product?.margin_percent > 0) {
    money.break_even_cpa_display = m(calculateBreakEvenCPA(aov, product.margin_percent));
  }

  const projected = pin?.projected_cpa_range_cents?.mid;
  if (projected > 0) {
    money.projected_cpa_display = m(projected);
    money.projected_confidence = pin?.projected_confidence || null;
    money.projected_source = pin?.projected_source || null;
    money.learning_floor_display = m(recommendedLearningDailyCents(projected));
  }
  if (dailyBudgetCents > 0) money.daily_budget_display = m(dailyBudgetCents);

  const days = daysToRead({ dailyBudgetCents, projectedCpaCents: projected });
  if (days) money.days_to_read = days;

  return Object.keys(money).length ? money : null;
}

/**
 * Everything the model is forbidden to claim, derived from what came back empty.
 *
 * Each entry names the FIELD and the CONSEQUENCE, because "no reviews" alone reads as
 * a data note while "do not quote what customers say" reads as an instruction.
 */
function buildMustNotClaim({ product, reviewCount, pixelState, pageOk }) {
  const out = [];

  if (!reviewCount) {
    out.push(
      "Customer reviews for this product — there are none on file. Do not quote them, paraphrase them,"
      + " allude to \"what customers say\", or describe a common complaint or praise.",
    );
  }
  if (!(product?.aov_cents > 0)) {
    out.push("The typical order value. It is not recorded, so do not state one or reason from one.");
  }
  if (!(product?.margin_percent > 0)) {
    out.push(
      "The profit margin, and therefore break-even. It is not recorded, so do not name a break-even"
      + " cost per sale and do not judge whether an offer is affordable.",
    );
  }
  if (!product?.product_type) {
    out.push("What kind of product this is (physical, digital, service, subscription). It is not recorded.");
  }
  if (!pageOk) {
    out.push(
      "Anything about what is ON their landing page. The read failed or never ran, so you have not"
      + " seen it. Say plainly that you could not open it rather than describing it.",
    );
  }
  if (pixelState !== "needs_mapping") {
    out.push(
      `Pixels, pixel events, or a pixel card on screen. map_pixel_events resolved "${pixelState || "unknown"}",`
      + " which means there is nothing for the user to do and no card for them to look at.",
    );
  }
  // ⚠️ ALWAYS, not conditionally. This field is populated on most accounts and is
  // populated WRONG on at least one live row (an Atlanta event studio carrying an
  // activewear brand's pain points). Its being non-empty is not evidence it is theirs.
  out.push(
    "Their customers' pain points or who their buyer is, taken from the brand record. Those lines are"
    + " Blot's own guess written by scraping their homepage at onboarding, they are known to be wrong"
    + " on live accounts, and reading them back is telling the owner their own website with your name on it.",
  );

  return out;
}

/**
 * @param {Object} p
 * @param {Object|null} p.audit           resolvePageAudit(...).audit
 * @param {string|null} p.auditCreatedAt  the row's created_at, for the age note
 * @param {Object|null} p.pin             the economics pin, product-scoped
 * @param {string|null} p.pixelState      resolvePixelMappingNeed(...).state
 * @param {Object|null} p.product         { price_cents, aov_cents, margin_percent, product_type }
 * @param {number} p.reviewCount          rows in product_reviews for this product
 * @param {number} p.priorCampaignCount   completed product_learnings rows
 * @param {number|null} p.dailyBudgetCents
 * @param {string} p.currency
 * @param {string} p.nowIso               caller supplies — keeps this pure
 * @returns {{facts: Object, must_not_claim: string[], first_campaign: boolean}}
 */
export function buildDiagnosisFacts({
  audit = null,
  auditCreatedAt = null,
  pin = null,
  pixelState = null,
  product = null,
  reviewCount = 0,
  priorCampaignCount = 0,
  pastAdSets = null,
  pastRelevance = null,
  pinnedCampaignId = null,
  productId = null,
  taggedProductNames = null,
  dailyBudgetCents = null,
  currency = "USD",
  nowIso = null,
}) {
  const page = pageFacts(audit, { auditCreatedAt, nowIso });
  const past = selectPastEvidence({
    pastAdSets,
    relevance: pastRelevance,
    objective: pin?.objective || null,
    pinnedCampaignId,
    // The owner's own campaign→product links, so a campaign they linked elsewhere is
    // excluded by their word rather than by our guess about a landing URL.
    productId: productId || product?.id || null,
    productNames: taggedProductNames,
    currency,
  });
  return {
    facts: {
      objective: pin?.objective || null,
      objective_origin: pin?.objective_origin || null,
      page,
      pixel: { state: pixelState || null },
      money: moneyFacts({ pin, product, dailyBudgetCents, currency }),
      // What they have actually spent on Meta before, from their own account.
      past_performance: past,
    },
    must_not_claim: buildMustNotClaim({
      product, reviewCount, pixelState, pageOk: page.ok,
    }),
    /**
     * ## ⚠️ THIS ASSERTED "NO PAST RESULTS" FOR OWNERS WHO HAD PLENTY
     *
     * It read `!(priorCampaignCount > 0)`, and priorCampaignCount is a row count on
     * `product_learnings` — a table that only holds campaigns BLOT itself ran and
     * graded. Every owner arriving with years of their own Meta history read as a
     * first-timer, and the diagnosis block then rendered "There are no past results"
     * into the prompt as a fact. On 2026-09-10 that is why Blot asked "Have you run
     * Blot ads before?" over an account holding a campaign that had spent $345.47
     * for one lead: it had been told, by this line, that none existed.
     *
     * Their own Meta account counts now. It is the same question and it is the
     * larger half of the answer.
     */
    first_campaign: !(priorCampaignCount > 0) && past.count === 0,
  };
}

/**
 * ⚠️ `pastPerformanceFacts` LIVED HERE AND PICKED ITS CAMPAIGN BY BEING THE WORST ONE.
 *
 * It sorted the owner's history by cost per result descending and spoke the top three,
 * on the theory that the expensive failure is the one worth talking about. That is
 * true of a campaign you already know is comparable, and false of a raw account list:
 * the most expensive row on an account is usually the one that spent almost nothing
 * and converted once. Live 2026-09-11 that is exactly what Blot planned from.
 *
 * See pastEvidence.js. Selection now runs the same relevance test the budget path
 * uses, applies a reliability floor, and accounts out loud for every campaign it did
 * not use.
 */
