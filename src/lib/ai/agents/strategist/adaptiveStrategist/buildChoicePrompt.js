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
  return [
    `Business: ${biz.name || "—"} · industry: ${biz.industry || "unknown"} · model: ${biz.business_model || "unknown"}`,
    `Brand voice: ${brand.voice || brand.description || "—"}`,
    `Value props: ${fmtList(brand.value_props)}`,
    `Words to avoid: ${fmtList(brand.words_to_avoid)}`,
    `Target audience: ${brand.target_audience || "—"}`,
    products.length ? `Products:\n${products.join("\n")}` : "Products: —",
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

export function buildChoicePrompt({ manifest, menu, numbers, contextSnapshot }) {
  return `You are Blot, a senior performance-marketing strategist. Choose the campaign strategy for THIS specific business. Be specific to them — never generic.

## The business
${renderBrief(contextSnapshot)}

## What you know vs don't (be honest — for anything Missing, pick a sensible default and say so in your bet/restraint; never invent the user's data)
${renderManifest(manifest)}

## Legal options you may choose from (objective → conversion events). Choose ONLY from these.
${renderMenu(menu)}

## Economics already computed for you (reason over these — do NOT restate or invent any numbers)
${renderNumbers(numbers)}

## Your task
Pick the single best strategy for this business:
- objective + conversion_event: choose a legal pair from the menu that matches how this business actually makes money.
- structure_approach + audience_approach: how to split and target.
- angle_directions: 2-5 qualitative creative angles grounded in this brand's voice and value props (no numbers).
- bet: one plain-language sentence on the strategic bet (no numbers, no jargon).
- restraint_reasons: what you're deliberately NOT doing and why (no numbers).

Output ONLY the structured choice. All budgets, CPAs, counts, and percentages are computed deterministically after your choice — you have no field for them.`;
}
