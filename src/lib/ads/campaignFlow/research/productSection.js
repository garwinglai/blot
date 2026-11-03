/**
 * The product and its economics, as facts with display strings.
 *
 * Break-even goes through resolveRevenuePerOrder, the one rule the plan and the
 * analyzer also use: unit price by default, because a cold buyer converts on the
 * advertised price and a store basket average is the wrong population. A subscription
 * with a stated lifetime value is worth that value, still multiplied by margin, never
 * by revenue. Every number arrives pre-formatted so the model never divides cents. Pure.
 */
import { formatMoney } from "@/lib/utils/money";
import { calculateBreakEvenCPA } from "@/lib/ads/business/mathHelpers";
import { resolveRevenuePerOrder } from "@/lib/ads/business/resolveRevenuePerOrder";

const positive = (n) => (Number.isFinite(Number(n)) && Number(n) > 0 ? Number(n) : null);

/**
 * ⚠️ A LIFETIME VALUE IS NAMED AS ONE, WITH WHERE IT CAME FROM (dogfood 2026-11-03). For a subscription
 * the money math runs on the lifetime value saved on the account, and Blot told the owner "$118 revenue
 * per order, break-even $88.50 per sale" on a $59 plan, with no source: it read as invented. The
 * display fields say per paying customer, how many payments that is, and when it was saved. Pure.
 */
export function lifetimeLabels({ revenueCents, breakEvenCents, priceCents, savedAt = null, money, source = "stated_ltv", type = "subscription" }) {
  const months = type === "subscription" && priceCents > 0 ? Math.round((revenueCents / priceCents) * 10) / 10 : null;
  const when = Date.parse(savedAt || "");
  const saved = Number.isFinite(when) ? ` on ${new Date(when).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}` : "";
  // ⚠️ SAVED ON THE PRODUCT NOW (2026-11-03): the product panel shows and edits it; the account value
  // is the fallback for a subscription with none of its own.
  const what = type === "service" ? "value per customer" : "lifetime value";
  const where = source === "customer_value" ? "saved on this product (they can change it in the product panel)" : `saved on their account${saved}`;
  return {
    [`${type === "service" ? "value" : "lifetime_value"}_per_customer_display`]: money(revenueCents),
    lifetime_value_source: `The ${what} ${where}${months ? `, about ${months} payments of ${money(priceCents)}` : ""}. Say where it comes from when you use it, and ask whether it still holds.`,
    break_even_per_customer_display: money(breakEvenCents),
  };
}

export function buildProductSection(row, { currency = "USD", statedLtvCents = null, statedLtvAt = null } = {}) {
  const valueSet = (row?.customer_value_cents > 0) || (statedLtvCents > 0);
  if (!row) return { found: false, missing: ["product"] };

  const price = positive(row.price_cents);
  const aov = positive(row.aov_cents);
  const margin = positive(row.margin_percent);
  const revenue = resolveRevenuePerOrder({ product: row, statedLtvCents });
  const breakEven = revenue && margin ? calculateBreakEvenCPA(revenue.cents, margin) : null;
  const money = (c) => (c ? formatMoney(c, currency) : null);

  const missing = [];
  if (!price) missing.push("price");
  if (!margin) missing.push("margin");
  if (!row.product_url) missing.push("product_url");
  if (!row.product_type) missing.push("product_type");
  if (row.product_type === "subscription" && !valueSet) missing.push("customer_lifetime");

  return {
    found: true,
    id: row.id,
    title: row.title || null,
    description: typeof row.description === "string" && row.description.trim() ? row.description.trim().slice(0, 600) : null,
    type: row.product_type || null,
    url: row.product_url || null,
    price_display: money(price),
    typical_order_display: aov && aov !== price ? money(aov) : null,
    margin_pct: margin,
    revenue_basis: revenue?.source || null,
    break_even_per_sale_cents: breakEven,
    ...(revenue?.source === "stated_ltv" || revenue?.source === "customer_value"
      ? lifetimeLabels({ revenueCents: revenue.cents, breakEvenCents: breakEven, priceCents: price, savedAt: statedLtvAt, money, source: revenue.source, type: row.product_type })
      : { break_even_per_sale_display: money(breakEven) }),
    units_sold_30d: Number.isFinite(row.units_sold_30d) ? row.units_sold_30d : null,
    missing,
  };
}
