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

export function buildProductSection(row, { currency = "USD", statedLtvCents = null } = {}) {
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
  if (row.product_type === "subscription" && !positive(statedLtvCents)) missing.push("customer_lifetime");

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
    break_even_per_sale_display: money(breakEven),
    units_sold_30d: Number.isFinite(row.units_sold_30d) ? row.units_sold_30d : null,
    missing,
  };
}
