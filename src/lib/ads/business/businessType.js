// What kind of business this is, read from its brand kit (moved from the old shot menus, item 6).

/**
 * Resolve a business type from whatever the brand kit knows. Deliberately
 * conservative: ECOMMERCE is the fallback because it is the existing behavior,
 * so an unrecognised business is no worse off than before this file existed.
 *
 * ⚠️ THE INDUSTRY LABEL ALONE IS NOT ENOUGH, and the miss is not rare.
 * "Professional Services" — one of the most common labels there is — matched
 * NOTHING here, fell through to the no-photo fallback, and made a florist a SaaS.
 * Live on 2026-08-13: an Atlanta event-florals studio got two ads art-directed as
 * "a single open planning card on a matte tablet screen" and "a booking
 * confirmation card on an aluminium tablet". Right pipeline, right angles,
 * software ads for a business that arranges flowers.
 *
 * The answer was sitting in the row next to it. The description said "full-service
 * event design and styling studio in Atlanta, offering custom balloon
 * installations, invitations, cakes, florals" — unambiguous. So read it.
 *
 * Matching runs as a PRECISION LADDER, most specific first, because the
 * description is long free text and a loose rule reads "customer service" on a
 * skincare brand and calls it a local service:
 *   1. software      — industry + description
 *   2. named trades  — industry + description (florist, salon, caterer, ...)
 *   3. ecommerce     — industry + description
 *   4. generic service words — INDUSTRY ONLY, never the description
 *   5. fallback      — unchanged
 *
 * @param {Object} args
 * @param {string} [args.industry] — brand kit industry / category text
 * @param {string} [args.description] — brand kit business description
 * @param {boolean} [args.hasProductPhoto] — a real product photo is in hand
 * @returns {"saas"|"app"|"local_service"|"ecommerce"}
 */
export function resolveBusinessType({ industry, description, hasProductPhoto = true } = {}) {
  const label = String(industry || "").toLowerCase();
  const t = `${label} ${String(description || "").toLowerCase()}`;

  if (/\b(saas|b2b|software|platform|dashboard|api|crm|analytics|automation|tool)\b/.test(t)) return "saas";
  if (/\b(app|mobile app|ios|android|game)\b/.test(t)) return "app";
  if (/\b(salon|barber|dentist|clinic|plumb|electric|hvac|landscap|cleaning|repair|restaurant|cafe|gym|studio|local|contractor|roofing|auto)\b/.test(t)) {
    return "local_service";
  }
  // Named trades the original list didn't reach. Every one of these sells work
  // performed, not an object shipped, so the ecommerce menu is wrong for all of
  // them and the SaaS menu is worse.
  if (/\b(florist|floral|florals|event design|event planning|wedding|weddings|caterer|catering|photographer|photography|videograph|bakery|baker|spa|massage|therapist|therapy|tattoo|tutor|tutoring|coach|coaching|law firm|attorney|realtor|real estate|veterinar|childcare|daycare|moving|movers|pest control|hair|nails|barbershop|detailing|installer|installation)\b/.test(t)) {
    return "local_service";
  }
  if (/\b(ecommerce|e-commerce|retail|apparel|clothing|beauty|skincare|supplement|furniture|jewel|food|beverage|pet)\b/.test(t)) {
    return "ecommerce";
  }
  // Generic service words, read off the INDUSTRY LABEL ONLY. A skincare brand's
  // description mentioning "customer service" must not become a local service,
  // but a business whose declared category is "Professional Services" is one.
  if (/\b(services?|consult\w*|agency|contracting|studio)\b/.test(label)) return "local_service";

  // No usable industry text. A business with no product photo is far more likely
  // to be selling something intangible than to be an ecommerce brand that simply
  // hasn't uploaded a picture — and the ecommerce menu is actively wrong there,
  // since every entry asks for an object that does not exist.
  return hasProductPhoto ? "ecommerce" : "saas";
}
