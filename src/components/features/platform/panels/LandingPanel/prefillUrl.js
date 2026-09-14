/**
 * Whether picking a product should fill in its address, and what with.
 *
 * ⚠️ Replace our own prefill, never what the owner typed. Comparing against the URL we last wrote
 * is what tells the two apart: a non-empty box alone would block switching products and leave the
 * first product's page in place. Editing one character makes the box theirs.
 *
 * @param {Object} args
 * @param {string} args.url        what is in the box now
 * @param {string} args.prefilled  what we last put there ("" when we never have)
 * @param {string} [args.productUrl] the newly picked product's address
 * @returns {string|null} the URL to fill in, or null to leave the box alone
 */
export function nextPrefill({ url, prefilled, productUrl }) {
  if (!productUrl) return null;
  const current = String(url || "").trim();
  // Empty box, or a box still holding exactly what we put in it.
  if (current && current !== String(prefilled || "").trim()) return null;
  // Re-picking the same product is not a change worth a re-render.
  if (current === productUrl) return null;
  return productUrl;
}
