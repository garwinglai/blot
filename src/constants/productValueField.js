/**
 * Which money field a product's "value" input edits, by product type (owner call 2026-11-03).
 *
 * A subscription is worth what a customer pays over the whole subscription, and a service what one
 * customer is worth (one job, or a monthly fee times the months a retainer runs). Both are stored in
 * products.customer_value_cents, which the money math reads first (resolveRevenuePerOrder). Physical
 * and digital products keep the average order value.
 */
const FIELDS = {
  subscription: { key: "customer_value_cents", label: "Lifetime value", hint: "What one customer pays over their whole subscription" },
  service: { key: "customer_value_cents", label: "Value per customer", hint: "One job, or monthly fee × months for a retainer" },
};
const AOV = { key: "aov_cents", label: "AOV", hint: "Avg basket — leave blank to use price" };

/** The value field for a product type. Pure. */
export const valueFieldFor = (productType) => FIELDS[productType] || AOV;

/**
 * The close rate field (products.close_rate_pct, 2026-11-03): the share of signups or leads that
 * become paying customers. Only a subscription or a service is sold through a lead, so only they
 * show it. Setup, the analysis and the daily check all read this one number.
 */
const CLOSE_RATE = {
  subscription: { label: "Signups who pay", hint: "Out of every 100 signups, how many become paying customers" },
  service: { label: "Leads who buy", hint: "Out of every 100 leads, how many become customers" },
};

/** The close rate field for a product type, or null when it has none. Pure. */
export const closeRateFieldFor = (productType) => CLOSE_RATE[productType] || null;
