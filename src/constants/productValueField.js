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
