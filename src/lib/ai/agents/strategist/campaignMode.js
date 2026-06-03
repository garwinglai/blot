/**
 * Campaign mode — is this a product/sales campaign or a lead-gen campaign?
 *
 * The intake is product-centric by default (pick a product → confirm its
 * economics). Lead-gen / service businesses have no product to advertise, so
 * they need a different intake path: the conversion's value comes from lead
 * economics (deal value × close rate), not a product's AOV.
 *
 * Mode is INFERRED from context, not asked as a separate step (Blot confirms it
 * conversationally): a business with no products in its catalog is treated as
 * lead-gen. An explicit user_inputs.campaign_mode override always wins — set by
 * Blot when the user confirms or declares their goal in chat (e.g. a product
 * business that wants leads, or a no-catalog business that's really selling).
 *
 * Pure: no I/O.
 */

/**
 * @param {Object} draft — working_draft
 * @param {Object} [contextSnapshot]
 * @returns {boolean} true when this should run the lead-gen intake path
 */
export function isLeadGenMode(draft, contextSnapshot) {
  const ui = draft?.user_inputs || {};
  if (ui.campaign_mode === "lead_gen") return true;
  if (ui.campaign_mode === "sales") return false;
  const cs = contextSnapshot || draft?.context_snapshot || null;
  const products = cs?.business?.products || [];
  return products.length === 0;
}

/**
 * The value of one lead/customer, in cents. Real lead-gen unit economics:
 * lead value = average deal value × close rate. A direct lead_value_cents wins
 * when the user already knows it. Returns null when unknown — the gap
 * classifier surfaces that as a HARD gap, and the builder runs volume-first.
 *
 * @param {Object} draft — working_draft
 * @returns {number|null} lead value in cents
 */
export function effectiveLeadValueCents(draft) {
  const ui = draft?.user_inputs || {};
  if (ui.lead_value_cents != null && ui.lead_value_cents > 0) return ui.lead_value_cents;
  if (ui.deal_value_cents != null && ui.deal_value_cents > 0 && ui.close_rate_pct != null && ui.close_rate_pct > 0) {
    return Math.round(ui.deal_value_cents * (ui.close_rate_pct / 100));
  }
  return null;
}
