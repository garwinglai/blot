/**
 * buildChoicePrompt — the strategist's prompt (BLOT-GENERIC-STRATEGIST-PLAN.md A4 + A3).
 *
 * Renders the high-signal brief about THIS user (so the output is specific, not
 * generic — the §3.5 specificity contract), the availability manifest (so the
 * strategist is honest about what it doesn't know), the legal options menu (so it
 * only chooses buildable objective/event pairs), and the precomputed economics
 * (so it reasons over real break-even math — but it does NOT output numbers; the
 * schema has no numeric slot and the numbers are computed for it).
 *
 * The LLM's job: choose objective + conversion event (from the menu), structure,
 * audience approach, and qualitative angle directions grounded in the brand —
 * and a one-line bet. Nothing numeric.
 */

import { OPTIMIZATION_EVENT_POSTURE } from "@/lib/ads/business/optimizationEventPosture";
import { LEARNING_PHASE_EVENTS } from "@/lib/ads/business/learningPhaseViability";
import { formatPriorKnowledge } from "@/services/analysis/formatPriorKnowledge";
import { renderStrategyGuidance } from "@/playbooks/metaGuidance";
import { EVENT_GUIDE } from "@/lib/ads/plan/optimizationEventLabels";

const fmtList = (xs) => (Array.isArray(xs) && xs.length ? xs.join(", ") : "—");

function renderBrief(cs) {
  const biz = cs?.business || {};
  const brand = biz.brand_kit || {};
  const products = (biz.products || []).slice(0, 8).map((p) => {
    const name = p.name || p.title || "product";
    const price = p.aov_cents ?? p.price_cents;
    const priceStr = price ? `$${(price / 100).toFixed(0)}` : "price unknown";
    const margin = p.margin_pct != null ? `${p.margin_pct}% margin` : "margin unknown";
    return `  - ${name} (${p.product_type || "type unknown"}, ${priceStr}, ${margin})`;
  });
  // Customer cohort — shown when present so the strategist can make the
  // retention call (whether to add a retention ad set). The builder clamps for
  // validity (audience must exist) + budget, but "is retention worth it?" given
  // this cohort is the strategist's judgment.
  const cohort = biz.cohort;
  const cohortLine = biz.has_cohort && cohort
    ? `Customer cohort: ${cohort.size ?? cohort.match_count ?? "?"} past customers${
        cohort.repeat_rate != null ? `, ${Math.round(cohort.repeat_rate * 100)}% repeat rate` : ""
      }`
    : "Customer cohort: none on file (no existing customer list to retarget or seed a retention ad set)";

  // Pixel maturity — recent conversion volume on the pixel. The strategist needs
  // this to make the conversion-event call (a cold pixel with no purchase history
  // reasons differently than a mature one). Mirrors judgeChoice's signal line so
  // the chooser and the judge see the SAME grounding (judgeChoice.js comment).
  const meta = cs?.meta || {};
  const pixels = Array.isArray(meta.pixels) ? meta.pixels : [];
  const pixelLine = !meta.connected
    ? "Pixel signal: ad account not connected (no conversion history — Meta optimizes from its broad signal until events accrue)"
    : pixels.length
      ? `Pixel signal: ${pixels
          .map((p) => {
            const sig = [];
            if (p.purchase_28d != null) sig.push(`${p.purchase_28d} purchases/28d`);
            if (p.lead_28d != null) sig.push(`${p.lead_28d} leads/28d`);
            return `${p.id || "pixel"} (${sig.join(", ") || "no recent conversions"})`;
          })
          .join("; ")}`
      : `Pixel signal: ${meta.pixel_id ? "present, no recent conversion data" : "none on file"}`;

  /**
   * ⚠️ "FIRING NOTHING" AND "FIRING PLENTY, NONE OF IT A CONVERSION" NEED
   * OPPOSITE ADVICE, and the signal line above cannot tell them apart. A live
   * pixel logged 5,680 page views and 50 button clicks in 28 days with not one
   * completed conversion among them: busy site, no measurement. Told only "no
   * conversions", a strategist reasons about traffic it already has. The fix is
   * not a bigger budget, it is firing a real event at the real moment, and Blot
   * can only say so if it is told the difference.
   */
  const totalFired = Object.values(meta.pixel_all_events_28d || {}).reduce((a, b) => a + b, 0);
  /**
   * ⚠️ "CONFIRMED NO CONVERSIONS" AND "NEVER ASKED" BOTH ARRIVE AS AN EMPTY MAP,
   * and only one of them is a finding. Skipping the card leaves volumes empty
   * too, so without the state check this claimed the owner "confirmed every
   * event is a click" about someone who confirmed nothing — a fabricated
   * confirmation, which is worse than the silence it replaced.
   */
  const measurementLine = meta.pixel_mapping_state === "resolved"
    && meta.pixel_has_no_conversion_event && totalFired > 0
    ? `Pixel measurement: the pixel is ACTIVE (${totalFired} events in 28d) but records NO completed `
      + `conversion — the owner confirmed every event it fires is a click or a page view. So there is no `
      + `conversion history to reason from, and none will accrue until they fire a real event at the `
      + `moment a conversion completes. Say this plainly; do not size a budget around a cost per result `
      + `you cannot ground, and do not read the absence as weak demand.`
    : meta.pixel_mapping_state === "unresolved" || meta.pixel_mapping_state === "ignored"
      ? "Pixel measurement: the owner has not said what their pixel's custom events mean, so conversion "
        + "counts are UNKNOWN rather than zero. Treat them as unmeasured and say so in your caveats."
      : null;

  return [
    `Business: ${biz.name || "—"} · industry: ${biz.industry || "unknown"} · model: ${biz.business_model || "unknown"}`,
    `Brand voice: ${brand.voice || brand.description || "—"}`,
    `Value props: ${fmtList(brand.value_props)}`,
    `Words to avoid: ${fmtList(brand.words_to_avoid)}`,
    `Target audience: ${brand.target_audience || "—"}`,
    products.length ? `Products:\n${products.join("\n")}` : "Products: —",
    cohortLine,
    pixelLine,
    ...(measurementLine ? [measurementLine] : []),
  ].join("\n");
}

function renderManifest(m) {
  if (!m) return "—";
  const absent = Object.entries(m)
    .filter(([k, v]) => v === "absent")
    .map(([k]) => k);
  const present = Object.entries(m)
    .filter(([k, v]) => v === "present")
    .map(([k]) => k);
  const lines = [
    `Known: ${present.length ? present.join(", ") : "—"}`,
    `Missing: ${absent.length ? absent.join(", ") : "none"}`,
  ];
  if (m.stale) lines.push(`(context snapshot is ${m.snapshot_age_days}d old — may be stale)`);
  return lines.join("\n");
}

/**
 * ⚠️ THIS RENDERED BARE ENUM NAMES, AND THE ORDER WAS DOING THE CHOOSING.
 *
 * "events [SUBSCRIBE, COMPLETE_REGISTRATION, LEAD]" tells the model nothing
 * about how those three differ, so the only thing separating them was their
 * position — and any order we picked was a recommendation we had not thought
 * through. Listing them by signal quality put the rarest event first; listing
 * them any other way just hid the bias.
 *
 * So: each event now carries what it IS and its signal-versus-volume trade-off,
 * and the list is sorted alphabetically precisely BECAUSE that carries no
 * meaning — with the ordering stated as meaningless in the header, so position
 * is not read as ranking. The model chooses on the facts and the business in
 * front of it.
 *
 * Alphabetical rather than shuffled on purpose: a menu that changes between
 * calls makes the prompt prefix volatile, and a volatile prefix defeats prompt
 * caching for everything after it.
 */
function renderMenu(menu) {
  const lines = (menu?.objectives || []).map((o) => {
    const events = [...(menu.events_by_objective?.[o] || [])].sort();
    const rendered = events.map((e) => {
      const g = EVENT_GUIDE[e];
      if (!g) return `      - ${e}`;
      const needs = g.needs_pixel ? ", needs a pixel" : "";
      return `      - ${e}: ${g.what}. Signal: ${g.signal}. Volume: ${g.volume}${needs}.`;
    });
    return `  - ${o}\n${rendered.join("\n")}`;
  });
  return lines.length ? lines.join("\n") : "  (no buildable objectives configured)";
}

/**
 * How this business converts, and what that does to signal density.
 *
 * This block exists because the objective call for a signup-led business used
 * to be a hardcoded map (business_model "saas" → Leads). That stated a bet as
 * if it were a fact. A subscription IS a sale, and Meta will optimize on a paid
 * subscription start directly — whether it SHOULD depends on whether the
 * revenue event clears the learning bar at this budget, not on the category.
 *
 * So: give the strategist the funnel shape, the arithmetic, and the attribution
 * constraint, and let it make the call. No rule, no override.
 */
function renderFunnelFacts(f) {
  if (!f) return null;
  const lines = [];

  if (f.productType) {
    const chargesOnLandingPath = f.productType === "physical_product" || f.productType === "digital_product";
    lines.push(
      chargesOnLandingPath
        ? `Money changes hands on the ad's landing path (product type: ${f.productType}). The conversion the ad drives IS the sale.`
        : `Money does NOT change hands on the ad's landing path (product type: ${f.productType}). The ad drives a signup, trial, or enquiry; revenue follows later.`,
    );
  }

  if (f.dailyBudgetCents > 0 && f.weeklyEventsAtBreakEven != null) {
    lines.push(
      `Learning-phase arithmetic: Meta needs about ${LEARNING_PHASE_EVENTS} conversions per ad set per week to exit learning. `
      + `At this budget, optimizing on the revenue event gives roughly ${f.weeklyEventsAtBreakEven} per week. `
      + (f.weeklyEventsAtBreakEven >= LEARNING_PHASE_EVENTS
        ? "That clears the bar, so the revenue event can carry delivery on its own."
        : "That is short of the bar, so a cheaper upstream event (a signup) may be the only way to give Meta enough to learn from. That is a budget constraint, not a fact about this kind of business."),
    );
  }

  if (f.productType === "subscription" || f.productType === "service") {
    lines.push(
      "Attribution constraint: Meta's default window is 7-day click / 1-day view. "
      + "A trial or free signup that converts to paid weeks later usually falls outside it, "
      + "so the paid conversion cannot reliably train delivery even when it is the real goal.",
    );
    if (f.hasStatedLtv) {
      lines.push("Lifetime value is on file, so the economics above already price a customer over their full lifetime, not one billing period.");
    } else {
      lines.push("No lifetime value on file, so the economics above use ONE billing period. Treat the break-even as a floor, not the true ceiling.");
    }
  }

  return lines.length ? lines.join("\n") : null;
}

function renderNumbers(n) {
  if (!n) return "—";
  const dollars = (c) => (c ? `$${(c / 100).toFixed(2)}` : "n/a");
  return [
    `Value per conversion: ${dollars(n.valuePerConversionCents)} · margin: ${n.marginPercent || "?"}%`,
    `Break-even CPA: ${dollars(n.breakEvenCpaCents)} · break-even ROAS: ${n.breakEvenRoas ? n.breakEvenRoas.toFixed(2) : "n/a"}`,
    `Target CPA (with profit buffer): ${dollars(n.targetCpaCents)}`,
  ].join("\n");
}

// Strategy principles (BLOT-GENERIC-STRATEGIST-PLAN.md Phase 6 — the formulaic
// strategy playbooks, moved into the strategist's context as judgment principles
// rather than code constants the engine executes). Sourced from Meta
// Advantage+/Andromeda guidance, Eugene Schwartz (Breakthrough Advertising), and
// Ogilvy. Framed as POSTURE the strategist applies with judgment — never a
// fill-in-the-blank template — so the angles stay specific to the brand.
// Evergreen advertising principles (objective fit, event posture, honoring the
// user, creative angles). The MetaMECHANICS that churn (structure/audience/budget
// control, the Andromeda era) live in metaGuidance.js and are rendered per-request
// with a dated freshness stamp — see buildChoicePrompt below — so they can be
// refreshed in one place and never silently go stale.
const STRATEGY_PRINCIPLES_HEAD = `Objective fit (choose the objective that matches the business's REAL goal):
- A business that wants sales/leads should use that objective directly — the modern algorithm learns even from a cold start, so you rarely need to "warm up" with a lower-intent objective first.
- The upper-funnel objectives (Traffic, Engagement, Awareness) are for when the genuine goal IS upper-funnel: Traffic for clicks to a destination (content, store visits, a page with no conversion event), Engagement for reactions/comments/video views on your content, Awareness for maximum reach/memorability. Choose one only when that is the real goal or the user explicitly asks — not as a default warm-up for a business that wants customers.
- Match the objective to how the business actually makes money and what the user said they want. When in doubt between an upper-funnel objective and a conversion objective for a business that wants customers, prefer the conversion objective.

${OPTIMIZATION_EVENT_POSTURE}
- Ground the call in this pixel's purchase history ("Pixel signal" above) and budget. Budget feasibility is handled downstream, so make the strategic call here — and if you choose a bootstrap event, name the graduate-back-to-Purchase plan in your bet.
- Do not pick the objective from what KIND of business this is. A subscription business that charges on the landing path is running a sale and can use Sales with a Subscribe event; a physical-product business running a waitlist is collecting signups. Read "How this business converts" above and choose on the funnel and the learning-phase arithmetic, not the category.
- For a signup-led funnel, CompleteRegistration is the honest event for an account creation or trial start — LEAD is for a form fill or demo request. Pick the one that names what the person actually does.

Honor the user's explicit request (when "What the user asked for" is present below):
- If the user explicitly asked for an objective, CHOOSE it — they have final say. Only override when that objective is not legal for their setup (not in the menu).
- But you are a strategist, not an order-taker. If you would otherwise have recommended a DIFFERENT objective for this business, still honor their request AND set \`objective_advisory\` to a short, plain-language note on the tradeoff (what they're giving up, what you'd suggest instead, and why). Be concrete to this business. No numbers.
- If their request matches what you'd recommend anyway, just choose it and leave \`objective_advisory\` empty — no need to manufacture a concern.`;

const STRATEGY_PRINCIPLES_ANGLES = `Creative angles (Schwartz awareness × funnel stage — posture, then ground in the brand):
- Match angle posture to where the audience is in awareness. Colder / less aware → curiosity, problem-agitation, a bold claim. Warmer / solution-aware → differentiation, mechanism, proof. Hottest / most aware → urgency, social proof, a direct nudge.
- SHAPE THE ANGLES TO THE OBJECTIVE you chose above. Sales / Leads → angles that sell the purchase or the signup (the reason to buy / to hand over their info). Traffic → angles that make the destination worth the click (what they'll find, why it's worth a look), not a purchase push. Awareness → angles built to stick in memory and link to the brand (distinctive, recognizable), not to convert. Engagement → angles that invite a reaction, comment, or watch. Do not write purchase-driving angles for a reach campaign.
- Ground EVERY angle in this brand's real value props, voice, and proof points. The posture above is direction, never a template — an angle a competitor could run verbatim is a failed angle.`;

/**
 * Render what the user explicitly asked for, when present. `statedIntent` is the
 * user's own request captured at plan-start (objective + free-text goal) — the
 * signal the "honor the user's explicit request" principle keys off. Omitted
 * entirely when the user didn't state an objective, so the strategist falls back
 * to inferring purely from business signals (the default behavior).
 */
function renderStatedRequest(statedIntent) {
  if (!statedIntent) return null;
  const { objective, goal } = statedIntent;
  if (!objective && !goal) return null;
  const lines = [];
  if (objective) lines.push(`Objective they asked for: ${objective}`);
  if (goal) lines.push(`In their words: "${goal}"`);
  return lines.join("\n");
}

export function buildChoicePrompt({ manifest, menu, numbers, contextSnapshot, statedIntent = null, priorKnowledge = null, productName = "this product", funnelFacts = null }) {
  const statedRequest = renderStatedRequest(statedIntent);
  const priorBlock = formatPriorKnowledge(priorKnowledge, { mode: "planning", productName });
  const funnelBlock = renderFunnelFacts(funnelFacts);
  return `You are Blot, a senior performance-marketing strategist. Choose the campaign strategy for THIS specific business. Be specific to them — never generic.

## The business
${renderBrief(contextSnapshot)}
${statedRequest ? `\n## What the user asked for (honor this — see "Honor the user's explicit request" below)\n${statedRequest}\n` : ""}
## What you know vs don't (be honest — for anything Missing, pick a sensible default and say so in your bet/restraint; never invent the user's data)
${renderManifest(manifest)}

${funnelBlock ? `## How this business converts (facts — reason from these, they are not a rule)\n${funnelBlock}\n` : ""}
## Legal options you may choose from (objective → conversion events). Choose ONLY from these.
Listed alphabetically. The order is NOT a ranking and carries no recommendation — pick on what each
event is, the signal-versus-volume trade-off stated with it, and this specific business. How to
weigh that trade-off is the conversion-event posture further down; the lines below are facts about
the events, not advice on which to take.
${renderMenu(menu)}

## Economics already computed for you (reason over these — do NOT restate or invent any numbers)
${renderNumbers(numbers)}
${priorBlock ? `\n## What this product has done before (reference, not rules)\n${priorBlock}\n` : ""}
## Strategy principles (apply judgment — these are posture, not rules to recite)
${STRATEGY_PRINCIPLES_HEAD}

Structure & audience — ${renderStrategyGuidance()}

${STRATEGY_PRINCIPLES_ANGLES}

## Your task
Pick the single best strategy for this business:
- objective + conversion_event: choose a legal pair from the menu that matches how this business actually makes money.
- structure_approach: prospecting only, or prospecting plus retention. Targeting itself is always broad + Advantage+ (the 2024+ default), so you choose the split, not the interest list.
- budget_control: CBO (default) or ABO — see the budget-control principle above.
- cpa_target_posture: balanced (default), scale_volume, or protect_margin — see the cost-per-sale-posture principle above.
- angle_directions: 2-5 qualitative creative angles grounded in this brand's voice and value props (no numbers).
- bet: one plain-language sentence on the strategic bet (no numbers, no jargon).
- restraint_reasons: what you're deliberately NOT doing and why (no numbers).

Output ONLY the structured choice. All budgets, CPAs, counts, and percentages are computed deterministically after your choice — you have no field for them.`;
}
