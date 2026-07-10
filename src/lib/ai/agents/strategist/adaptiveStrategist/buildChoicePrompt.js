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
import { formatPriorKnowledge } from "@/services/analysis/formatPriorKnowledge";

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

  return [
    `Business: ${biz.name || "—"} · industry: ${biz.industry || "unknown"} · model: ${biz.business_model || "unknown"}`,
    `Brand voice: ${brand.voice || brand.description || "—"}`,
    `Value props: ${fmtList(brand.value_props)}`,
    `Words to avoid: ${fmtList(brand.words_to_avoid)}`,
    `Target audience: ${brand.target_audience || "—"}`,
    products.length ? `Products:\n${products.join("\n")}` : "Products: —",
    cohortLine,
    pixelLine,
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

function renderMenu(menu) {
  const lines = (menu?.objectives || []).map(
    (o) => `  - ${o}: events [${(menu.events_by_objective?.[o] || []).join(", ")}]`,
  );
  return lines.length ? lines.join("\n") : "  (no buildable objectives configured)";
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
const STRATEGY_PRINCIPLES = `Objective fit (choose the objective that matches the business's REAL goal):
- A business that wants sales/leads should use that objective directly — the modern algorithm learns even from a cold start, so you rarely need to "warm up" with a lower-intent objective first.
- The upper-funnel objectives (Traffic, Engagement, Awareness) are for when the genuine goal IS upper-funnel: Traffic for clicks to a destination (content, store visits, a page with no conversion event), Engagement for reactions/comments/video views on your content, Awareness for maximum reach/memorability. Choose one only when that is the real goal or the user explicitly asks — not as a default warm-up for a business that wants customers.
- Match the objective to how the business actually makes money and what the user said they want. When in doubt between an upper-funnel objective and a conversion objective for a business that wants customers, prefer the conversion objective.

${OPTIMIZATION_EVENT_POSTURE}
- Ground the call in this pixel's purchase history ("Pixel signal" above) and budget. Budget feasibility is handled downstream, so make the strategic call here — and if you choose a bootstrap event, name the graduate-back-to-Purchase plan in your bet.

Honor the user's explicit request (when "What the user asked for" is present below):
- If the user explicitly asked for an objective, CHOOSE it — they have final say. Only override when that objective is not legal for their setup (not in the menu).
- But you are a strategist, not an order-taker. If you would otherwise have recommended a DIFFERENT objective for this business, still honor their request AND set \`objective_advisory\` to a short, plain-language note on the tradeoff (what they're giving up, what you'd suggest instead, and why). Be concrete to this business. No numbers.
- If their request matches what you'd recommend anyway, just choose it and leave \`objective_advisory\` empty — no need to manufacture a concern.

Structure & audience (Meta Advantage+/Andromeda era):
- Creative diversity is the primary performance lever today, NOT audience micro-segmentation. Test variety in the CREATIVE; keep targeting broad and let Meta's algorithm find buyers.
- Default to broad / Advantage+ targeting. Reach for lookalike or interest targeting only when there is a strong seed (a real customer list) or a niche broad can't find efficiently — and say why.
- Cold start (new account, little or no conversion signal): one broad prospecting ad set. Splitting budget across many ad sets starves each of the conversions Meta needs to exit the learning phase.
- Low value-per-conversion or a small budget: keep the structure simple (a single ad set). You cannot afford fragmented learning.
- Add a retention / retargeting ad set ONLY when a usable audience exists (customer list, site-visitor pool). With none, go prospecting-only.
- Budget control: default to CBO (Meta shifts spend to the ad set that's working). Choose ABO (fixed budget per ad set) ONLY when you run more than one ad set AND a split must HOLD — e.g. a retention ad set Meta would otherwise starve by pouring everything into prospecting. With a single ad set they're identical, so leave it CBO.
- Cost-per-sale posture: how hard to push the target CPA against break-even. Default balanced. Go scale_volume (pay closer to break-even to win more auctions) when margin is healthy AND the goal is growth — buying volume now to learn the channel. Go protect_margin (reserve more cushion) when margin is thin or the product can't absorb a soft first week. This sets ambition, not a bid cap; ground it in THIS product's margin and the user's goal.

Creative angles (Schwartz awareness × funnel stage — posture, then ground in the brand):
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

export function buildChoicePrompt({ manifest, menu, numbers, contextSnapshot, statedIntent = null, priorKnowledge = null, productName = "this product" }) {
  const statedRequest = renderStatedRequest(statedIntent);
  const priorBlock = formatPriorKnowledge(priorKnowledge, { mode: "planning", productName });
  return `You are Blot, a senior performance-marketing strategist. Choose the campaign strategy for THIS specific business. Be specific to them — never generic.

## The business
${renderBrief(contextSnapshot)}
${statedRequest ? `\n## What the user asked for (honor this — see "Honor the user's explicit request" below)\n${statedRequest}\n` : ""}
## What you know vs don't (be honest — for anything Missing, pick a sensible default and say so in your bet/restraint; never invent the user's data)
${renderManifest(manifest)}

## Legal options you may choose from (objective → conversion events). Choose ONLY from these.
${renderMenu(menu)}

## Economics already computed for you (reason over these — do NOT restate or invent any numbers)
${renderNumbers(numbers)}
${priorBlock ? `\n## What this product has done before (reference, not rules)\n${priorBlock}\n` : ""}
## Strategy principles (apply judgment — these are posture, not rules to recite)
${STRATEGY_PRINCIPLES}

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
