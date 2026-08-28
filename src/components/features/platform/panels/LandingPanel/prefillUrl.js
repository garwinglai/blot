/**
 * Whether picking a product should fill in its address, and what with.
 *
 * ⚠️ "DO NOT OVERWRITE WHAT THEY TYPED" WAS RIGHT AND THE TEST FOR IT WAS WRONG. The guard was
 * `if (url.trim()) return` — anything in the box stops the prefill. But the box is not always the
 * owner's: the previous product put a URL there too, so switching products was blocked by our own
 * prefill and the form quietly kept the FIRST product's page. Pick the Ellie Pad, switch to
 * something else, hit Analyze, and Blot reads the wrong page and reports on it confidently.
 *
 * The missing piece is knowing which URL WE wrote. Compared against that, the rule becomes what it
 * was always meant to be: replace our own prefill, never touch a word the owner typed. As soon as
 * they edit a single character the value stops matching and the box is theirs again.
 *
 * Pure and separate so the rule can be tested without mounting a form — this is exactly the kind of
 * three-line condition that reads as obviously correct and is not.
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
