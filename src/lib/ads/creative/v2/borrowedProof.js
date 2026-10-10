/**
 * A review count or a star rating that is true of another product, not the one this ad sells. Pure.
 *
 * ⚠️ THE NUMBER IS REAL, THE PRODUCT IS NOT (production 2026-10-10). An ad for UNREAL's Peanut
 * Butter Cups Seasonal Box ran "4.8 stars", which the record gives the Halloween Variety Pack. The
 * figure checks passed it, since 4.8 is on file. A rating stands only when the product's own record
 * gives it, or a fact that names this product line does (the same cups in a value bag count).
 * With no product in scope there is nothing to hold it to, so nothing is checked.
 */
const PROOF = [
  /(\d[\d,]*(?:\.\d+)?)\s*\+?\s*(?:[★⭐]+|-?\s*stars?\b|(?:\w+\s+){0,2}?(?:reviews?|ratings?)\b)/gi,
  /\b(?:rated|rating(?:\s+of)?|averag\w*)\s+(\d(?:\.\d+)?)/gi,
  /(\d(?:\.\d+)?)\s*(?:\/|out of)\s*5\b/gi,
];
const GENERIC = new Set(["the", "a", "an", "and", "of", "for", "with", "box", "pack", "bag", "set", "seasonal", "limited", "edition", "new"]);
const bare = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9.]+/g, " ").trim();
// "Packs" and "Pack", "Cups" and "Cup" name one product line (production 2026-10-10: the Variety
// Packs' own "89 are 5-star" was read as another product's, since the fact says "Variety Pack").
const stem = (w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
const num = (n) => String(n).replace(/,/g, "");

/** The words that name this product line: the title before any " - " variant, without pack words. */
export function productLineWords(title) {
  return bare(String(title || "").split(/\s[-–|]\s/)[0]).split(" ").map(stem).filter((w) => w && !GENERIC.has(w));
}

// "5 stars" and "out of 5" name the scale, not a claim: "89 of 104 gave it 5 stars" claims 89 and 104.
const SCALE = new Set(["5", "5.0"]);
export function proofNumbers(text) {
  return [...new Set(PROOF.flatMap((re) => [...String(text || "").matchAll(re)].map((m) => num(m[1]))))].filter((n) => !SCALE.has(n));
}

export function borrowedProof(items, research, name) {
  const product = research?.sections?.product;
  const line = productLineWords(product?.title);
  if (!line.length) return [];
  const own = bare(JSON.stringify(product));
  const facts = Object.values(research?.sections?.facts || {}).filter(Array.isArray).flat().map(String);
  const has = (text, n) => ` ${bare(text).replace(/,/g, "")} `.includes(` ${n} `);
  const aboutThis = (fact) => { const words = bare(fact).split(" ").map(stem); return line.every((w) => words.includes(w)); };
  return items.flatMap((item, i) => {
    const said = proofNumbers([item?.hook, item?.picture, item?.headline, item?.primary_text, item?.description].join("\n"));
    for (const n of said) {
      if (has(own, n)) continue;
      const holding = facts.filter((f) => has(f, n));
      if (!holding.length || holding.some(aboutThis)) continue;
      return [`${name(i)} gives "${n}" as proof, but on file that is said of another product: "${holding[0].slice(0, 90)}". Use proof about ${product.title}, or make the point without it.`];
    }
    return [];
  });
}
