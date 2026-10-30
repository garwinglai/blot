/**
 * Analyzer — step 2: reason (the single LLM call).
 *
 * Takes the deterministic fact sheet (gatherFacts) and produces the verdict + a set of
 * findings (diagnosis + a paired action or watch). The model owns NONE of the math — it
 * judges and prioritizes over facts that are already computed, and never invents a number.
 *
 * It runs a pro media buyer's method (job → validity → trust → money verdict → locate the
 * binding constraint → the move) and reaches for the lens that fits the symptom. A
 * finding's action targets an entity by its `ref` (e.g. "ad:2"); analyzeCampaign resolves
 * ref → real Meta id via the guard.
 */

import { z } from "zod";
import { streamObject } from "ai";
import { generateObjectWithFallback, resolveModelConfig } from "@/lib/ai/core/router";
import { recordLLMUsage } from "@/lib/billing/credits";
import { buildTodayLine } from "@/lib/utils/dateFormat";
import { SYSTEM_PROMPT, SYSTEM_PROMPT_SLIM, ACTION_TYPES } from "./systemPrompt";
import { slimFactsForPrompt } from "./factView/slimFacts";
// ⚠️ NOTHING FROM pageAnalysisBrief IS IMPORTED HERE ANY MORE, AND THAT IS THE CHANGE. This call no
// longer reads the page — auditLandingPage does, through the same brief — so embedding the reading
// standard here would be a second copy of it competing with the one that ran.
import { formatPriorKnowledge } from "@/services/analysis/formatPriorKnowledge";

/**
 * ⚠️ THE ANALYZER DELIBERATELY DOES NOT CACHE ITS PROMPT. It used to, and the cache
 * NEVER ONCE PAID BACK — removed 2026-09-24 on ten runs of real ledger evidence.
 *
 * Every run wrote ~30,000 cache tokens and read back exactly ZERO:
 *
 *   in_tok   cache_write   cache_read
 *    61,451      30,965         0
 *    59,294      29,897         0
 *    55,342      29,631         0        ... all ten, cache_read = 0
 *
 * Including FIVE runs three minutes apart on 2026-09-22, which is well inside any
 * TTL. So this was not a TTL problem and lengthening the TTL would not have fixed
 * it — the written prefix is not stable run to run (the cache_write counts differ
 * between consecutive runs, which is the tell). A write costs a premium over plain
 * input and a read that never comes can never earn it back, so every analysis was
 * paying ~7% extra for nothing.
 *
 * WHY NOT FIX THE PREFIX INSTEAD: there is very little to win even if it worked.
 * checkAnalysisCooldown blocks a repeat read of the same campaign for 15 minutes,
 * and the daily agent runs 24 hours apart — both far outside the 5m window. The only
 * beneficiary would be a cron sweeping several DIFFERENT campaigns inside one window,
 * which is worth a measurement, not a standing premium. Re-open this with numbers, not
 * with a hunch.
 *
 * ⚠️ IT ALSO MIS-PRICED ITSELF, AND THAT IS THE REAL LESSON. The breakpoint here was
 * written as a bare `{ type: "ephemeral" }` with no `ttl`, so Anthropic applied its 5m
 * default and billed the 1.25x write premium — while costUsdForLLM, which reads the one
 * shared PROMPT_CACHE_TTL constant, charged 2x. Every analysis over-billed the user by
 * ~21%. cacheControlCoverage.test.js now fails the build on any cacheControl that does
 * not carry the shared constant, so a call site cannot quietly request a TTL the bill
 * does not price.
 */

// The curated prior-knowledge block for the analyzer: judge this campaign against
// the product's OWN history, but the live data wins (analysis framing). Empty
// string when there are no priors, so buildReasonRequest's filter(Boolean) drops it.
function priorKnowledgeBlock(context) {
  const block = formatPriorKnowledge(context.priorKnowledge, { mode: "analysis", productName: context.productName });
  return block ? `## WHAT THIS PRODUCT HAS DONE BEFORE (reference, not rules)\n${block}` : "";
}

// The executable action vocabulary (ACTION_TYPES) and the analyst's instructions live in
// systemPrompt.js; the registry stays the single source for which levers exist.

const COMPOSITE = ["healthy", "watch", "warning", "critical", "unknown"];
const CONFIDENCE = ["high", "medium", "low"];
const URGENCY = ["now", "soon", "monitor"];

// Schema is intentionally PERMISSIVE. A strict z.enum() or a tight .max() makes
// the model fail the WHOLE object on a single stray value or an overshoot
// ("No object generated: response did not match schema") → we drop to the
// fallback report and lose the verdict + recommendations entirely. The valid
// values are taught in the prompt; the guard validates action_type and we coerce
// composite_health post-generation. Loosen here, enforce deterministically
// downstream — same lesson as funnelEstimator (refinements/tight caps cascade).
//
// ⚠️ TWO SEPARATE ANTHROPIC CEILINGS, AND FIXING ONE CAN BREAK THE OTHER.
// The grammar compiled from this schema is rejected outright by BOTH of:
//   400 "too many optional parameters (25) ... (limit: 24)"
//   400 "too many parameters with union types (19 ... type arrays or anyOf).
//        This causes exponential compilation cost ... (limit: 16 with unions)"
// Both are TOTAL counts across nested objects AND array items, not per level.
//   - OPTIONAL = absent from `required`. `.optional()` AND `.default()` both count.
//   - UNION = a JSON-Schema type array or anyOf. Every `.nullable()` is one.
// So the two budgets pull against each other: on 2026-08-24 this sheet sat at 25
// optionals and every analysis 400'd; converting all of them to `.nullable()`
// cleared that and immediately hit the union ceiling at 19 (2026-08-25). Chasing
// one number into the other is the trap — spend BOTH budgets deliberately.
//
// The rule that keeps both low: default to a PLAIN REQUIRED field, and reach for
// `.nullable()` only where absence is genuinely part of the meaning (target_ref
// null = campaign-level, page_url null = not a page finding, thesis_status null =
// no change). "The model might not bother filling this in" is NOT such a case —
// grammar-constrained decoding forces every required key to be present, so a
// required field cannot cause the "did not match schema" failure this file's
// permissiveness exists to prevent. It can only carry a junk value, and coerce()
// below plus the guard already absorb those (every consumer downstream reads these
// through `|| null` / `|| "info"` / a default-mapping, so "" is safe).
// Arrays stay plain required — a constrained model emits [] when it has nothing.
//
// Current spend: 0 / 24 optional, 7 / 16 union. The tripwire in
// __tests__/analysisSchemaShape.test.js asserts both, so a new field cannot
// quietly walk either budget to the edge again.

// ⚠️ THE DECISION ITSELF, NOT A DIRECTION FOR CHAT TO FILL IN. The card used to carry only the
// kind of move, and the amount, the angle or the new ad set's audience was worked out later in
// chat by a run that never did the analysis. Owner's call (2026-10-28): the analysis decides,
// the card holds it, chat discusses and executes it. The one exception is a new ad's ANGLE:
// testing angles is a judgment the owner makes with Blot in chat, so the card says where the
// new ad goes and why, never which angle. Every field is plain required, using
// ""/0/[] for "does not apply to this move", so the schema's two ceilings stay untouched
// (analysisSchemaShape). guard/changeSpec keeps only what applies to each action_type.
// A factory, not a shared const: one zod object used twice can compile to a `$ref`, and every
// analysis rides on Anthropic compiling this schema, so each use gets its own plain copy.
const changeSchema = () => z.object({
  summary: z.string(), // the exact change in one plain sentence, as the card shows it
  budget: z.number(), // dollars after the change (scale/reduce), or a new ad set's daily budget; 0 = n/a
  audience: z.string(), // test_new_angle: who the new ad set reaches, and why
  age_min: z.number(), // test_new_angle / audience_edit: 0 = keep the ad set's
  age_max: z.number(), // test_new_angle / audience_edit: 0 = keep the ad set's
  // ⚠️ ONE LIST, READ BY THE MOVE: placement_edit platforms, geo_edit places ("US", "US-CA"),
  // audience_edit words ("women", "advantage_off"). Separate fields hit Anthropic's TOTAL grammar
  // size (400 "compiled grammar is too large", every read failed) at three more fields, a limit
  // apart from the optional/union ceilings, and this schema is embedded twice. Fold, don't add.
  targets: z.array(z.string()),
});

// One executable move. Validated/resolved in guard, then persisted to
// lifecycle_actions so the report's Approve button executes it on Meta.
const RecommendationSchema = z.object({
  action_type: z.string(), // validated against ACTION_TYPES in guard
  title: z.string(), // a SHORT, specific card title — what makes THIS move distinct
  // NULLABLE, and one of only seven: null is the campaign-level target, not a
  // missing answer. "adset:0" | "ad:2" | null.
  target_ref: z.string().nullable(),
  why: z.string().min(1), // the move + the number that justifies it
  goal: z.string(), // the VALUE to the owner, in their terms (money/customers)
  urgency: z.string(), // coerced to now|soon|monitor in guard (URGENCY_SEVERITY[x] || "info")
  priority_rank: z.number(), // 1-based importance across ALL cards this run (see worklist)
  // ⚠️ SOME MOVES ARE ONLY CORRECT TOGETHER, AND HALF OF ONE IS WORSE THAN NEITHER.
  // Consolidation is the case that forced this: pause the starved ad set AND move its
  // budget to the survivor. Approve only the pause and the campaign loses that spend
  // outright; approve only the raise and the split it was meant to fix is still there.
  // Two of the four outcomes are worse than doing nothing, and one card per action made
  // them equally likely. Recommendations sharing a non-empty group_id are ONE decision:
  // the guard keeps or drops them as a unit, the report renders them as a single card
  // with ordered steps, and chat works the whole group. "" = a standalone move, which is
  // the common case. Plain required, never optional/nullable — the schema has two
  // Anthropic ceilings and a required string spends from neither (analysisSchemaShape).
  group_id: z.string(),
  change: changeSchema(),
});

// A non-executable next-step — a check, a question, or a manual task the owner should do
// that is NOT a Meta action. Renders as a card with no Approve button, beside the executable
// moves, so ALL next-steps live in one place and Blot never has to write a to-do list in the
// body. Each becomes an analysis_ledger row Blot can track and feed forward (the owner answers
// or marks it done in chat). Schema stays PERMISSIVE (strings, no z.enum) for the same reason
// the rest of this file does — a stray value must never fail the whole object; we coerce
// `kind` downstream and the prompt teaches the vocabulary.
const AdvisorySchema = z.object({
  title: z.string().min(1), // the check / question / task, short
  why: z.string().min(1), // what to confirm or why it matters
  // 'check' (confirm something) | 'question' (you need a number only the owner has) |
  // 'manual_task' (an off-Meta fix Blot can't execute). Defaults to 'check' downstream.
  kind: z.string(), // mapKind() downstream defaults anything unrecognised to 'advisory'
  // For a question whose answer changes the math, name the durable fact it captures
  // (e.g. 'lead_close_rate', 'avg_sale_value_cents') and the shape of the answer.
  // Both NULLABLE: null means "this advisory is not a question", which is a real
  // distinction the ledger reads, not an unfilled slot.
  fact_key: z.string().nullable(),
  answer_kind: z.string().nullable(), // ratio | dollars | number | text
  // Blot's own recommended answer to a question, in answer_kind's units (dollars, a ratio, a
  // number), pre-filled on the card so the owner can accept it. 0 = none. Plain, not nullable:
  // the schema is near Anthropic's grammar-size ceiling (project_analyzer_schema_ceiling).
  suggested_value: z.number(),
  // For a manual_task: what to watch once it's done (rides into monitoring next run).
  monitor: z.string().nullable(), // NULLABLE: null = not a manual_task, nothing to watch
  // ── Landing-page anchoring (page fixes only) ──
  // Which page the fix belongs to, and which top-to-bottom screenshot section it's about
  // (1 = above the fold). Blot already reads the page in labelled sections, so asking for the
  // index it was already citing in prose is nearly free — and it lets the UI show the owner the
  // exact slice of their page a finding refers to instead of making them hunt for it. Section
  // granularity on purpose: vision models are unreliable at pixel coordinates but solid at
  // "which of these N images". Null on every non-page advisory.
  // NULLABLE on purpose: null on every non-page advisory, and findPriorDestinationCheck
  // MATCHES on this value to void a stale pre-launch read. "" would silently break that.
  page_url: z.string().nullable(),
  priority_rank: z.number(), // 1-based importance across ALL cards this run (see worklist)
});

// A decision about an EXISTING open card the owner already sees (from `open_worklist` in
// CONTINUITY), addressed by its short handle. Every run Blot re-ranks the whole board and
// clears anything the fresh read resolves — so a still-valid card keeps its place (aging in
// view) and a recovered one leaves with a reason, but nothing is dropped by being forgotten.
const WorklistUpdateSchema = z.object({
  ref: z.string(), // the open card's handle from open_worklist, e.g. "w1"
  // No unions here: applyWorklistDecisions already treats falsy as "no decision"
  // (`if (w.cleared)`, `if (w.clear_reason)`), so false and "" carry the same meaning
  // null would, for free.
  priority_rank: z.number(), // its new importance in this run's ranking
  cleared: z.boolean(), // true = the latest data resolves it (leaves the active board)
  clear_reason: z.string(), // why it cleared, in plain words ("frequency recovered to 1.8x")
  // ⚠️ A CARD OUTLIVES THE READ THAT CREATED IT. Re-rank and clear were the only two verbs
  // here, and neither fits the case that actually happened on 2026-08-26: a card said "the
  // page converts only 0.32% of all visitors, so it, not the ads, is capping this campaign",
  // and the next read RETRACTED that number (0.32% was the whole site; this campaign's own
  // share of visitors was 0.66%, too small to judge the page from). The card was still the
  // right move — but its stated reason was now a claim Blot had just walked back, sitting at
  // priority 1 above a body that disowned it. Clearing it would have been wrong (the move
  // stands), re-ranking says nothing about the why, and prose in the body cannot reach a
  // card. So a read may also AMEND the reason on a card it is keeping.
  // "" = leave the existing why alone, which is the common case.
  revised_why: z.string(),
  // The card's exact change as this read would make it now, in the same shape as a new move's
  // `change`. summary "" = leave the change alone. Lets a read adjust a card to what moved under
  // it (a budget changed outside Blot, a paused ad) instead of only keeping or clearing it.
  revised_change: changeSchema(),
});

// The living-plan update (P7). PERMISSIVE like the rest of this file — strings, no
// z.enum — so a stray phase/status value never fails the whole object; livingState.js
// clamps enums, trims, and drops junk. `decided` = NEW durable conclusions this run
// (appended to history); `watching_for` = the CURRENT state-triggered decision points
// (replaces the prior watch-list). See the "LIVING PLAN" prompt beat.
const PlanUpdateSchema = z.object({
  // Both NULLABLE, and load-bearing: applyLivingStateUpdate KEEPS the prior value on
  // null (`norm.thesis_status ?? prev.thesis_status`). "" would fail the enum check and
  // read as null anyway, but null is what the merge semantics are written against.
  thesis_status: z.string().nullable(), // too_early | holding | at_risk | broken | proven
  phase: z.string().nullable(),         // learning | reading | scaling | fixing | winding_down | holding
  decided: z.array(z.string()), // new conclusions, e.g. "Killed the eco angle — 0 sales in 4 days"
  watching_for: z.array(
    z.object({ watch: z.string(), decision: z.string() }),
  ), // e.g. { watch: "CPA stays above the $50 break-even 2 more days", decision: "kill it" }
});

export const AnalysisSchema = z.object({
  // The analysis itself, as free-form MARKDOWN — Blot owns the formatting (prose,
  // tables, lists, headings, ```chart and ```creative fences). This is the ONE place
  // the model's judgment is unconstrained: it writes the read however serves the owner.
  //
  // ⚠️ BODY FIRST, AND THERE IS NO SEPARATE `headline` FIELD. There used to be one, declared
  // above the body, and that ORDER was the bug: the grammar-compiled output path emits keys in
  // schema order, so the model wrote a one-sentence verdict BEFORE the analysis meant to
  // justify it, then developed the argument as it wrote the body. On 2026-08-26 that shipped a
  // read whose headline said the owner "paused it at the right time" over a body concluding she
  // paused before spending enough to learn anything. Both were the model's own words, written
  // minutes apart, about the same decision. Two independently-composed verdicts on one campaign
  // will eventually disagree, and the reader has no way to tell which one Blot means — worse,
  // the headline is the half that gets quoted onward (the campaigns overview, chat context, the
  // next run's snapshots), so the drifted one outlives the read that contradicted it.
  //
  // The fix is ONE composition, not two: the body opens with the verdict as its own short
  // paragraph, and coerce() lifts that paragraph into `headline` (see splitRead). The verdict on
  // screen is then a SLICE of the argument instead of a second guess at it, and it cannot
  // contradict the body because it IS the body's first line.
  body: z.string(),
  // The grade, emitted AFTER the body for the same reason — a judgment should follow the
  // reasoning, not lead it. Plain required string, coerced post-generation. Left un-enumerated
  // (not z.enum) so a stray value can never fail the whole object — coerce() maps anything
  // outside COMPOSITE to "unknown". That is the permissiveness that matters here; a union
  // would only add a null the coercion already handles, at the cost of a union slot.
  composite_health: z.string(),
  // The executable moves — each rendered as an approval card (Approve acts on Meta).
  // No .max(): a tight cap fails the WHOLE object on overshoot; we slice downstream.
  // These are NEW moves this run; re-ranking/clearing existing ones rides in `worklist`.
  recommendations: z.array(RecommendationSchema),
  // Non-executable checks — render as cards without Approve, in the same section. NEW ones only.
  advisories: z.array(AdvisorySchema),
  // Decisions about the cards the owner ALREADY has open (re-rank / clear), by handle. Empty on a
  // first analysis (no open cards yet). Lets the board persist and stay ranked across reanalyses.
  worklist: z.array(WorklistUpdateSchema),
  // The LIVING PLAN update (P7) — your evolved strategic thread, written back onto the plan so the
  // NEXT read builds on it. Every field inside is nullable and permissive (coerced/validated
  // downstream in livingState.js), and normalizeLivingStateUpdate returns null — a clean no-op —
  // when the whole update is empty. This is your ASSESSMENT, not an action: every
  // real move still rides in `recommendations` → the owner's Approve button.
  plan_update: PlanUpdateSchema,
});

// ── Analyzer reasoning config ─────────────────────────────────────────
// Extended thinking gives the analyzer a scratchpad to DIAGNOSE before it commits to the
// structured verdict — the single highest-value reasoning step in the product. It runs on its
// own `campaignRead` chain (Opus 4.8 only, see modelRegistry), decoupled from chat. Constraints
// verified against the live API:
//   1. Structured output forces a tool, which Anthropic forbids alongside thinking, so we force
//      the NATIVE output_format path (structuredOutputMode) — no forced tool, thinking-compatible.
//   2. Opus 4.8 thinks with thinking.adaptive + an effort knob (passing `enabled` 400s on Opus).
//   3. Temperature is stripped under thinking, so none is sent.
//
// ⚠️ MEDIUM, MEASURED, NOT A SETTING. Eval 2026-10-28 (planted-truth campaign, 3 runs each,
// blind graded): high 148s / $0.39, medium 113s / $0.33, low 55s / $0.23, every one 5 of 5
// calls right with no wrong moves; medium ranked best blind. Low wrote reads a quarter shorter
// and ranked lower, and the test campaign was too easy to show whether it loses judgment on a
// hard one, so low is only the retry: a second answer fast, rather than a second slow miss.
export const ANALYZER_CHAIN = "campaignRead";
export const ANALYZER_EFFORT = "medium";
const ANALYZER_RETRY_EFFORT = "low";
// max_tokens covers thinking + the visible answer, so leave generous headroom for the markdown
// body on top of the scratchpad.
export const ANALYZER_MAX_OUTPUT_TOKENS = 20000;

// Thinking options for the analyzer's structured call. Null for any model with no analyzer
// config, so the router makes a plain call for it.
export function analyzerProviderOptions(modelKey, effort = ANALYZER_EFFORT) {
  if (modelKey === "claude-opus")
    return { anthropic: { thinking: { type: "adaptive" }, effort, structuredOutputMode: "outputFormat" } };
  return null;
}

// The fact sheet is handed over WHOLE — it organizes the data, it does not gate it.
// We only drop REDUNDANT tokens, never insight: the long signed image URLs (the
// images ride as image parts), and the raw per-day arrays (funnel-stage `series` and
// `daily_series`). The day-by-day SIGNAL is already summarized in `metric_trends`
// (recent-vs-prior per metric), `snapshots`, and `result_trend` — so the raw arrays
// are pure token cost for the model. They stay in the persisted signals for the UI
// charts; this only leans the prompt, which trims latency with no loss of judgment.
export function leanFactsForPrompt(factSheet) {
  const ads = factSheet.ads
    ? factSheet.ads.map(({ imageUrl, generatedImageUrl, thumbnailUrl, frameUrls, fullImageUrl, ctr, ...a }) => ({
      ...a,
      /**
       * ⚠️ "ctr" MEANT TWO DIFFERENT THINGS IN ONE FACT SHEET, AND THE READ FLIPPED BETWEEN THEM.
       * At campaign level `metricSnapshot` deliberately computes ctr_pct from LINK clicks, so it
       * matches the funnel. Per ad, Meta's own `insights.ctr` came through untouched under the same
       * bare name — and that counts EVERY click, including likes, comments and profile taps.
       *
       * Measured on blot.dev's own campaign: the refund ad is 4.90% all-clicks and 2.99% link. Two
       * consecutive reads of that identical paused data printed a table headed "Link CTR" reading
       * 4.9 / 5.1 / 2.8 on one run and 3.0 / 3.2 / 1.5 on the next. The second is right; the first
       * inflated every ad's click rate by about 60% and stated it as fact, against a benchmark.
       *
       * The model was not guessing carelessly — it was handed a field called `ctr` and a field
       * called `funnel.link_ctr_pct` and no way to know which one the column it was writing meant.
       * Naming both for what they count removes the choice. Renamed HERE rather than in gatherFacts
       * because `ctr` is the persisted key the health row and the UI charts read.
       */
      all_clicks_ctr_pct: ctr ?? null,
      // The one that matches the funnel and the campaign-level ctr_pct — clicks that went to the
      // site. Lifted out of `funnel` so it sits beside its twin instead of a level down.
      link_ctr_pct: a.funnel?.link_ctr_pct ?? null,
    }))
    : factSheet.ads;
  const funnel = factSheet.funnel
    ? { ...factSheet.funnel, stages: (factSheet.funnel.stages || []).map(({ series, ...s }) => s) }
    : factSheet.funnel;
  return { ...factSheet, ads, funnel, daily_series: undefined };
}

// Build the system + user message once, so the streaming and non-streaming paths
// send the model EXACTLY the same thing. Images are raw BYTES (Uint8Array), never
// URLs — Anthropic fetches image URLs server-side and honors robots.txt, so a
// Meta-CDN URL would throw and kill the call. Bytes ride inline.
// The text half of the landing-page audit (the screenshot tiles ride as image parts). When the
// page couldn't be read, we still say so + which leak it was, so the model advises a manual check.
/**
 * Which read this is and how old. A reused read can be up to a week old, and the page may have
 * changed since. With the date the model can weigh it against the numbers instead of taking it as
 * today's page.
 */
function readWhen(lp) {
  const day = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const fixed = lp.fixed_at ? `, made after the owner marked a fix to this page done on ${day(lp.fixed_at)}` : "";
  if (!lp.reused) return ` (read fresh for this analysis${fixed})`;
  const at = Date.parse(lp.read_at);
  if (!Number.isFinite(at)) return " (this is the read on file from an earlier check, not one made for this analysis)";
  const days = Math.max(0, Math.floor((Date.now() - at) / 86400000));
  const age = days === 0 ? "earlier today" : days === 1 ? "1 day ago" : `${days} days ago`;
  return ` (this is the read on file from ${day(lp.read_at)}, ${age}, made by an earlier check and not for this analysis. The page may have changed since)`;
}

function buildOneLandingPageBlock(lp, { index, total }) {
  const who = lp.ad_name || lp.ad_ref || (lp.proactive ? "the highest-spend ad" : "the worst-leaking ad");
  const stage = lp.weak_stage || "landing";
  // Label each page when there are several, so a finding can name WHICH destination it's about
  // and the owner knows which page to go fix.
  const label = total > 1 ? `PAGE ${index + 1} of ${total} — ` : "";
  // ⚠️ WHY WE OPENED THE PAGE CHANGES WHAT MAY BE CLAIMED ABOUT IT. Told "this ad
  // leaks here, diagnose it" when nothing is leaking, a model will find something —
  // it was handed a premise, not a question. The routine read has to ASK, and has to
  // be explicitly allowed to answer "the page is fine".
  const why = lp.proactive
    ? `Nothing in the numbers points at this page — it is being read because it is where most of the money lands, which is the routine check an agency runs on day one.`
    : `This ad leaks at the ${stage} stage.`;
  if (!lp.readable) {
    return [
      `## LANDING PAGE — ${label}could not be read`,
      lp.proactive
        ? `${who}'s destination (${lp.url || "no URL on the ad"}) could not be opened (${lp.skipped_reason}), and nothing in the numbers points at the page. Say nothing about it unless something else in the read raises it.`
        : `${who} leaks at the ${stage} stage, but its destination (${lp.url || "no URL on the ad"}) could not be opened (${lp.skipped_reason}). You cannot see the page — emit an ADVISORY telling the owner to open it and check the leak themselves (does it deliver the ad's promise, is the offer + CTA clear, does it load fast).`,
    ].join("\n");
  }
  /**
   * ⚠️ THIS IS A READ THAT ALREADY HAPPENED, NOT A PAGE TO REVIEW. The page used to arrive here as
   * its own text plus fourteen screenshots, and this call did the reading — inside a prompt already
   * judging creatives, budgets, audiences and writing the whole report. It now arrives as a finished
   * professional read from the same engine the panel and the campaign build use, so the same page
   * cannot come back "fine" from one surface and carrying five problems from another.
   *
   * What is left to do here is the half only THIS call can do: tie the findings to the money. It
   * holds the funnel, the spend, the plan, the prior reads and the ad creatives; the page read does
   * not. A finding is worth surfacing when it explains a number.
   */
  const a = lp.audit || {};
  const findings = (a.findings || []).map(
    (f, i) => `  ${i + 1}. [${f.severity}${f.effort ? `, ${f.effort} to fix` : ""}] ${f.issue}\n     What to change: ${f.fix}`,
  );
  const task = lp.proactive
    ? "Nothing in the numbers points at this page, so raise a finding ONLY if it explains something else in this read. Saying the page is fine is a real answer. The owner already sees this list — do not repeat it back."
    : `Use these findings to explain the ${stage} leak, and remember the owner is looking at this same list: name only the ones you can put a number against. If none of them explains the leak, say so plainly rather than reaching for the nearest one — the leak may be upstream of the page.`;
  return [
    `## LANDING PAGE — ${label}destination for ${who} (${lp.url})`,
    // ⚠️ SAY WHICH READ THIS IS. A reused row was stored by an earlier check — the campaign build,
    // the panel, a previous analysis — and was NOT made with this leak or this ad in mind. Left
    // unsaid, the model treats a week-old general read as a diagnosis of today's leak.
    `${why} It has already been read in full${lp.matched_ad ? ", against this ad's own copy and picture" : ""}${readWhen(lp)}. You did not see the page yourself — do NOT describe anything that is not below.`,
    a.page_type ? `Read as: ${a.page_type}.` : "",
    a.verdict ? `Verdict: ${a.verdict}.` : "",
    a.summary ? `Summary: ${a.summary}` : "",
    findings.length ? `Findings, worst money first:\n${findings.join("\n")}` : "Findings: none. The read found nothing wrong with this page.",
    (a.working || []).length ? `Already working: ${(a.working || []).join(" / ")}` : "",
    task,
  ].filter(Boolean).join("\n");
}

// Every distinct leaking destination, as a finished read. Accepts the array; a single page renders
// with no PAGE labels. HOW a page gets read lives in auditLandingPage + the shared brief — this only
// carries what came back and says what to do with it.
function buildLandingPageBlock(landingPages) {
  const pages = (Array.isArray(landingPages) ? landingPages : [landingPages]).filter(Boolean);
  if (!pages.length) return "";
  const header =
    pages.length > 1
      ? `## LANDING PAGES — ${pages.length} distinct destinations are leaking, worst first. Diagnose EACH one, and say which page every page-fix belongs to.\n`
      : "";
  return header + pages.map((lp, i) => buildOneLandingPageBlock(lp, { index: i, total: pages.length })).join("\n\n");
}

/**
 * Which fact view the model reads, for the full read AND the morning check (both build here).
 * "slim" (factView/slimFacts.js) is the default since 2026-10-09: measurements only, no verdict
 * labels, every day shown. It beat the labelled view blind on 6 mornings (scripts/agent-eval/
 * factViewCompare.mjs: avg rank 1.45 vs 2.27, 30% fewer input tokens). ANALYSIS_FACT_VIEW=current
 * brings the labelled view back without a deploy of code.
 */
const factViewOf = (context) => context.factView || process.env.ANALYSIS_FACT_VIEW || "slim";

/** Yesterday in the owner's timezone: the last full day the slim view's daily rows run to. */
function yesterdayIn(timeZone) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: timeZone || "UTC" }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
}

export function buildReasonRequest(factSheet, context = {}) {
  const slim = factViewOf(context) === "slim";
  const textPrompt = [
    // Anchor every date the model reasons about in the owner's timezone (the server is UTC).
    // `actions_taken` carry days_since (relative); derive any calendar date from this TODAY,
    // never from the model's own clock.
    buildTodayLine(context.timeZone),
    `## CAMPAIGN`,
    `Name: ${context.campaignName || "(unknown)"} | Objective: ${context.objective || "(unknown)"}`,
    context.businessContextNote ? `Note: ${context.businessContextNote}` : "",
    context.product ? "## PRODUCT (what this campaign is selling)" : "",
    context.product ? JSON.stringify(context.product, null, 2) : "",
    context.plan
      ? context.plan.built_outside_blot
        ? "## CAMPAIGN PLAN (built outside Blot: no strategy on record, a goal only if the owner set one, and your own thread from earlier reads)"
        : "## CAMPAIGN PLAN (the strategy this campaign launched on — present only for Blot-built campaigns)"
      : "",
    context.plan ? JSON.stringify(context.plan, null, 2) : "",
    context.priorResults ? "## PAST RESULTS (this product's recent campaigns — calibrate against them)" : "",
    context.priorResults ? JSON.stringify(context.priorResults, null, 2) : "",
    priorKnowledgeBlock(context),
    context.priorAnalyses ? "## CONTINUITY — your prior reads of THIS campaign and the actions the owner has taken since" : "",
    context.priorAnalyses ? JSON.stringify(context.priorAnalyses, null, 2) : "",
    // The full build history, grouped by angle with its execution count. Carries its own
    // heading + reading instructions (formatCreativeLedger), so it drops in whole.
    context.creativeLedger || "",
    "",
    "## FACT SHEET",
    JSON.stringify(slim ? slimFactsForPrompt({ ...leanFactsForPrompt(factSheet), daily_series: factSheet.daily_series }, { yesterday: yesterdayIn(context.timeZone) }) : leanFactsForPrompt(factSheet), null, 2),
    "",
    buildLandingPageBlock(context.landingPages),
    // The slim view carries no state labels, so it gets no state-specific instructions: the
    // fact-sheet section tells the model how to read a campaign that is not delivering.
    slim
      ? "Write the read (body, whose first paragraph is the verdict), the grade (composite_health), and the cards."
      : factSheet.status === "data_insufficient"
      ? "Data is below the significance floor. The honest verdict is 'give it more time': use the body to say what is missing, WHEN it will be enough (`significance.projection` — as a day the owner can diarise, delivery and economics named separately), and what to watch until then. Emit NO hard scale/kill recommendations. If the `operational` array is non-empty (for example tracking may not be firing), let that drive the verdict even though data is thin."
      : factSheet.campaign_state === "ended"
        ? "This campaign is not actively delivering. Write the body as a RETROSPECTIVE in past tense: how it performed, where the funnel leaked, what worked and what did not. Do NOT emit live recommendations (scaling budget, killing ads) — any recommendation is about what to do differently next time (new angle, new audience, refreshed creative)."
        : factSheet.campaign_state === "dormant"
          ? "This campaign is DORMANT: Meta lists it ACTIVE but it has not spent in over a week (see `recency.days_since_last_delivery`). OPEN the body with that — your first paragraph is the verdict, and dormancy is the most important fact about this campaign. The numbers below are its LIFETIME picture and its LAST ACTIVE days (the `metric_trends` ranges show when), NOT current performance — treat them as history, never as 'this week' or 'this month' momentum. Then diagnose: how it did while it ran, what worked (use the creative images), and what to fix BEFORE relaunching. Do NOT emit live budget or kill moves; recommendations are about relaunch readiness (refresh the fatigued/weak creative, fix the single-ad dependency, confirm budget/targeting). Nothing is delivering, so NOTHING is urgent today: use urgency 'soon' or 'monitor', never 'now'."
          : "Write the read (body, whose first paragraph is the verdict), the grade (composite_health), and the cards.",
  ]
    .filter(Boolean)
    .join("\n");

  const textPart = { type: "text", text: textPrompt };
  const content = [textPart];
  for (const c of context.creativeImages || []) {
    if (!c?.image) continue;
    // Carousels arrive as several images for the SAME ad ref, labelled "frame X of N".
    const frameLabel = c.frame_count > 1 ? ` frame ${c.frame} of ${c.frame_count}` : "";
    content.push({
      type: "text",
      text: `Creative for ${c.ref}${c.angle_id ? ` (angle: ${c.angle_id})` : ""}${frameLabel} — "${c.name || "ad"}", $${((c.spend_cents || 0) / 100).toFixed(0)} spent:`,
    });
    content.push({ type: "image", image: c.image });
  }
  /**
   * ⚠️ NO LANDING-PAGE SCREENSHOTS. They used to ride here — up to fourteen tiles per page, three
   * pages — and this call did the page reading itself. The page is now read by auditLandingPage,
   * the same engine the panel and the campaign build use, and arrives as a finished read in the
   * text prompt (buildLandingPageBlock).
   *
   * The ad creatives above STAY. This call still has to judge them, and it is what lets it tie a
   * page finding to the ad that is bleeding on it.
   *
   * ⚠️ THE ONE THING GIVEN UP is comparing the ad image to the page image inside this call. That is
   * covered where the comparison is actually made: the leaking ad's copy AND picture are sent into
   * the page read itself (see landingPageAudits.resolveLandingPageAudits). If that ever stops
   * happening, the ad-to-page match is gone from the product, not merely moved.
   */
  return {
    system: slim ? SYSTEM_PROMPT_SLIM : SYSTEM_PROMPT,
    messages: [{ role: "user", content }],
    textOnlyMessages: [{ role: "user", content: [textPart] }],
    hadImages: content.length > 1,
  };
}

/**
 * How long a paragraph may be and still be lifted whole as the verdict.
 *
 * ⚠️ THIS CAP USED TO DISCARD THE VERDICT ENTIRELY, AND IT FIRED ON 43% OF REAL READS.
 * Measured 2026-09-21 by re-running this function over every analysis ever written: of the
 * seven reads that produced a real body, three lost their verdict, and all three lost it to
 * length alone at 458, 460 and 540 characters. Every one was a well-formed verdict.
 *
 * The loss was invisible where you would look for it and severe everywhere else. The Report
 * tab degrades cleanly (the body still opens with the verdict, so the page reads fine), which
 * is exactly why it went unnoticed — while `assembleCampaignsOverview` lost its verdict line,
 * `buildCampaignContext` never told chat what Blot concluded, `fetchPriorAnalyses` handed the
 * NEXT run a snapshot with no prior read in it, and the scheduler's notification — designed to
 * be the verdict and nothing else — fell back to "Your campaign report is ready".
 *
 * So two changes, and the second matters more than the number: the cap now sits above what the
 * model actually writes, and going over it DEGRADES rather than drops (see splitRead — the
 * first sentence is lifted and the remainder stays at the head of the body). A silent drop is
 * never the right answer for a field five surfaces read.
 */
const VERDICT_MAX_CHARS = 600;
// Markdown structure at the start of any line in the lead: heading, quote, table row, fence, a
// bullet (`-`/`*`/`+` FOLLOWED BY A SPACE, so `**bold**` and a hyphenated word both pass) or a
// numbered item (`1.`/`1)`, so a verdict opening "3 of your 4 ads..." passes).
const MD_STRUCTURE = /^\s*([#>|`]|[-*+]\s|\d+[.)]\s)/;

/**
 * Split the model's single written read into the verdict line + the rest.
 *
 * The report shows the verdict on its own line above the read, and the campaigns overview, chat
 * context and the next run's snapshots all quote it. It is NOT a field the model writes
 * separately — see the AnalysisSchema note for why that drifted — it is the body's opening
 * paragraph, lifted out here.
 *
 * Extraction stays CONSERVATIVE about SHAPE: markdown structure in the opening paragraph is
 * refused outright, because promoting a table row or a heading to the verdict is the expensive
 * wrong answer. It is no longer conservative about LENGTH — an over-long paragraph is still a
 * verdict, so it degrades to its first sentence instead of being thrown away (see
 * VERDICT_MAX_CHARS for the 43% this cost).
 *
 * Nothing is ever duplicated and nothing is ever lost: whatever is not lifted stays at the head
 * of the body.
 */
export function splitRead(body) {
  if (typeof body !== "string") return { headline: "", body: "" };
  const text = body.trim();
  if (!text) return { headline: "", body: "" };
  const brk = text.search(/\n[ \t]*\n/); // the first blank line = end of the opening paragraph
  if (brk === -1) return { headline: "", body: text }; // one block; nothing to lift it from
  const lead = text.slice(0, brk).trim();
  const rest = text.slice(brk).trim();
  if (!lead || !rest) return { headline: "", body: text };
  // Shape first, and it is absolute: a structural lead is not a verdict at any length, so it
  // must not reach the sentence fallback below either.
  if (lead.split("\n").some((l) => MD_STRUCTURE.test(l))) return { headline: "", body: text };
  if (lead.length <= VERDICT_MAX_CHARS) return { headline: lead, body: rest };
  // Too long to show whole. Lift the sentence it opens with and leave the rest of the paragraph
  // where it was, so the verdict slot is filled and the read still says everything it said.
  const cut = firstSentence(lead);
  if (!cut || cut.sentence.length > VERDICT_MAX_CHARS) return { headline: "", body: text };
  return { headline: cut.sentence, body: `${cut.remainder}\n\n${rest}` };
}

/**
 * The sentence a paragraph opens with, and everything after it. Null when there is no sentence
 * boundary to cut on, or nothing left over — either way there is no honest split.
 *
 * ⚠️ THE WHITESPACE LOOKAHEAD IS WHAT KEEPS "$24.58" AND "2.39x" WHOLE. A bare `[.!?]` cuts a
 * verdict in the middle of its own number, which is the one thing worse than a long verdict.
 * `reportCopy.splitHeadline` guards the same way for notification titles; it is deliberately not
 * shared with this, because it also strips markdown and cuts at a hundred characters — right for
 * a phone's notification row, wrong for a rendered prose line.
 */
function firstSentence(text) {
  const m = text.match(/^([\s\S]*?[.!?])\s+(\S[\s\S]*)$/);
  if (!m) return null;
  const sentence = m[1].trim();
  const remainder = m[2].trim();
  return sentence && remainder ? { sentence, remainder } : null;
}

// Coerce the free-string health field onto the allowed set, lift the verdict out of the body,
// default each finding's severity, and cap the list (schema stays permissive so an overshoot
// never fails the whole object). 8 is a loose backstop above the ~6 the prompt aims for.
function coerce(object) {
  if (!COMPOSITE.includes(object.composite_health)) object.composite_health = "unknown";
  if (typeof object.body !== "string") object.body = "";
  // ONE composition, split into the verdict line + the read. Every return path in this file
  // funnels through coerce(), so this is the single place `headline` comes into existence.
  const split = splitRead(object.body);
  /**
   * ⚠️ A LOST VERDICT IS SILENT ON FIVE SURFACES, AND IT HAS NOW HAPPENED TWICE. `splitRead` returns
   * an empty headline when the body opens with a heading or a bullet instead of a plain paragraph,
   * and the report headline, the scheduler notification title, the campaigns-list line and two
   * snapshot readers all just render nothing. The 420-char cap that discarded 43% of verdicts was
   * found the same way — by measuring, not by anyone noticing.
   *
   * So say it. The body is still returned in full: a heading-first read genuinely has no verdict
   * sentence, and manufacturing one here would put words in Blot's mouth that the body never wrote.
   */
  if (!split.headline) {
    console.warn(`[analysis] NO VERDICT LIFTED — the body opens with "${String(object.body || "").slice(0, 60).replace(/\n/g, " ")}…". The report headline, notification title and campaigns-list line will be empty.`);
  }
  object.headline = split.headline;
  object.body = split.body;
  if (!split.headline && object.body) {
    // Not fatal (the body still leads with its verdict on screen) but it does leave the
    // overview and chat context without a one-liner, so make it visible rather than silent.
    console.warn("[analyzer] no verdict paragraph to lift from the read; headline left empty");
  }
  // Loose backstops above the handful the prompt aims for (schema stays permissive so
  // an overshoot never fails the whole object). Guard validates each move downstream.
  // These also restore the shapes the schema's old `.default([])` used to guarantee —
  // it now says `null` instead (see the .nullable() note above), and every caller
  // downstream expects a real array.
  object.recommendations = Array.isArray(object.recommendations) ? object.recommendations.slice(0, 8) : [];
  object.advisories = Array.isArray(object.advisories) ? object.advisories.slice(0, 6) : [];
  object.worklist = Array.isArray(object.worklist) ? object.worklist : [];
  return object;
}

/**
 * Non-streaming reason (also the fallback for streamReason). Robust: retries a
 * schema miss once, then drops images for a text-only attempt before giving up.
 * @param {object} factSheet - gatherFacts() output
 * @param {object} context   - { campaignName, objective, businessContextNote, creativeImages }
 * @returns {Promise<{ ok: boolean, analysis?: object, error?: string }>}
 */
export async function reason(factSheet, context = {}) {
  const { system, messages, textOnlyMessages, hadImages } = buildReasonRequest(factSheet, context);
  // Opus at medium effort, forcing the native output_format path. max_tokens covers the
  // scratchpad + body.
  const runOnce = (msgs, effort) =>
    generateObjectWithFallback(ANALYZER_CHAIN, {
      schema: AnalysisSchema,
      system,
      messages: msgs,
      maxOutputTokens: ANALYZER_MAX_OUTPUT_TOKENS,
      meter: context.meter, // COGS metering (undefined for background/unauthed runs)
      providerOptionsFor: (key) => analyzerProviderOptions(key, effort),
    });

  // The router does NOT retry a NoObjectGeneratedError — one stochastic schema miss
  // drops us straight to fallback. Retry once, at low effort: a fresh sample almost always
  // parses, and after a failed attempt the owner is already waiting.
  let lastError;
  for (const effort of [ANALYZER_EFFORT, ANALYZER_RETRY_EFFORT]) {
    try {
      const { object } = await runOnce(messages, effort);
      return { ok: true, analysis: coerce(object) };
    } catch (err) {
      lastError = err;
    }
  }

  // A vision/image hiccup must never cost the whole analysis — retry text-only.
  if (hadImages) {
    try {
      const { object } = await runOnce(textOnlyMessages, ANALYZER_RETRY_EFFORT);
      return { ok: true, analysis: coerce(object) };
    } catch (err) {
      lastError = err;
    }
  }
  // Every attempt is gone. Leave a breadcrumb: the caller only reports
  // "Couldn't finish reading this campaign just now", which says nothing about why.
  console.error("[analyzer] reason exhausted all attempts:", lastError?.message || lastError);
  return { ok: false, error: lastError?.message };
}

/**
 * Streaming reason — the report path. Streams partial analysis objects to onPartial
 * as the model writes, so the UI fills in the verdict + points live. Same prompt and
 * schema as reason(); on any stream/parse failure it falls back to the robust
 * non-streaming reason() (emitting its result once) so quality is never sacrificed.
 * @param {function} onPartial - called with each partial analysis object
 */
export async function streamReason(factSheet, context = {}, onPartial) {
  const { system, messages } = buildReasonRequest(factSheet, context);
  const { key, config } = resolveModelConfig(ANALYZER_CHAIN);
  try {
    const po = analyzerProviderOptions(key);
    // ⚠️ streamObject NEVER SETTLES `result.object` WHEN THE PROVIDER CALL FAILS.
    // It resolves/rejects that promise only from the stream's `finish` chunk, so an
    // error raised before the first token (a 400 on the schema, an auth failure, a
    // refused request) produces no finish chunk, no rejection, and no throw — the
    // error goes to `onError`, which DEFAULTS TO A BARE console.error. On 2026-08-24
    // that turned a schema 400 into a request that sat on `await result.object` until
    // Vercel killed it at the 300s ceiling: the fallback below never ran, the client
    // got no `done` and no `error` event, and the Report tab showed "No report yet"
    // with no reason. Capture the error and race it, so a dead stream reaches reason()
    // in milliseconds instead of burning the whole function budget in silence.
    let onStreamError;
    const streamFailed = new Promise((_, reject) => { onStreamError = reject; });
    streamFailed.catch(() => {}); // never an unhandled rejection when the stream succeeds
    const result = streamObject({
      model: config.model,
      schema: AnalysisSchema,
      system,
      messages,
      maxOutputTokens: ANALYZER_MAX_OUTPUT_TOKENS,
      onError: ({ error }) => onStreamError(error),
      ...(po ? { providerOptions: po } : {}),
    });
    // Drain + final validation as ONE promise so the race also covers a stream that
    // stalls mid-write, not just one that dies before it opens.
    const streamed = (async () => {
      for await (const partial of result.partialObjectStream) onPartial?.(partial);
      return result.object; // validated final (throws if the schema fails)
    })();
    streamed.catch(() => {}); // it loses the race on failure; don't let it resurface
    const object = await Promise.race([streamed, streamFailed]);
    // Raw streamObject bypasses the router, so meter here explicitly. `key` is the
    // registry key resolveModelConfig chose (LLM_PRICES key). Never blocks the return.
    try {
      await recordLLMUsage({ meter: context.meter, model: key, usage: await result.usage });
    } catch {}
    return { ok: true, analysis: coerce(object) };
  } catch (err) {
    // Say WHY in the logs. This was a bare `catch {}`, so the one run that mattered
    // left nothing to read but the SDK's own console.error and a timeout.
    console.error("[analyzer] streamReason failed, falling back to non-streaming:", err?.message || err);
    // A read the schema refused was still a full Opus generation, billed to us. The AI SDK puts
    // its usage on the error; meter it before the fallback runs (and meters itself) again.
    if (err?.usage) {
      try { await recordLLMUsage({ meter: context.meter, model: key, usage: err.usage }); } catch {}
    }
    const fb = await reason(factSheet, context);
    if (fb.ok) onPartial?.(fb.analysis);
    return fb;
  }
}

export const __test__ = { ACTION_TYPES, COMPOSITE, CONFIDENCE, URGENCY, buildLandingPageBlock, SYSTEM_PROMPT };
