/**
 * Map the product catalog (useProducts shape) onto ChoiceModal options.
 *
 * The right column carries the numbers the choice actually turns on — unit
 * price and margin decide break-even, so an advertiser picking between two
 * products is picking between two sets of economics, not two names. Missing
 * values say "Not set" rather than being hidden: a product with no margin is a
 * product Blot can only judge on return on ad spend, and that is worth seeing
 * BEFORE the campaign is built, not after.
 */

const money = (cents) =>
  typeof cents === "number" ? `$${(cents / 100).toFixed(2)}` : "Not set";

const percent = (pct) => (typeof pct === "number" ? `${pct}%` : "Not set");

export function productChoices(products = []) {
  return (products || []).map((p) => {
    const thumb = p.images?.[0]?.thumb_url || p.images?.[0]?.url || null;
    return {
      key: p.dbId,
      label: p.title || "Untitled product",
      sublabel: money(p.price_cents),
      media: thumb,
      detail: {
        media: thumb,
        heading: p.title || "Untitled product",
        body: p.description || null,
        facts: [
          { label: "Price", value: money(p.price_cents) },
          { label: "Margin", value: percent(p.margin_percent) },
          ...(p.aov_cents != null
            ? [{ label: "Avg order", value: money(p.aov_cents) }]
            : []),
          ...(p.product_url ? [{ label: "Page", value: p.product_url }] : []),
        ],
      },
    };
  });
}
