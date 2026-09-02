/**
 * What a research run is ABOUT, and what makes two runs the same subject.
 *
 * ⚠️ THE KEY IS THE WHOLE POINT OF STORING RUNS AT ALL. A snapshot of a
 * competitive set is table stakes — the owner could scroll the Ad Library
 * themselves. What they cannot do by hand is remember August well enough to
 * diff it against December. That comparison only exists if a later run can find
 * the earlier one, and the key is how it does.
 *
 * ⚠️ WORD ORDER IS DROPPED BECAUSE THE AD LIBRARY DROPS IT. Matching there is
 * unordered, so "dog cooling mat" and "cooling mat dog" are one search that
 * returns one result set. Keying them apart would split one thread into two and
 * silently lose the diff — the same reasoning as termKey in
 * services/onboarding/competitorResearch.js, which learned it on a retry loop
 * that produced three permutations of a term that had already failed.
 */

/** Same words in any order, any casing, any punctuation = the same subject. */
export function subjectKey(subject) {
  return String(subject || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(" ");
}

/**
 * The label a run carries when the owner did not name one.
 *
 * ⚠️ NAMED COMPETITORS WIN OVER THE PRODUCT. Asking for "Rhykin, PuppyPad" and
 * getting a run filed under "Cooling Mat" would make the history list describe
 * something the owner did not ask for, and the thread it stacks into would be
 * the wrong one.
 */
export function deriveSubject({ named = [], productTitle = null, businessName = null } = {}) {
  const names = (Array.isArray(named) ? named : [])
    .map((n) => (typeof n === "string" ? n : n?.page_name))
    .map((n) => String(n || "").trim())
    .filter(Boolean);
  if (names.length) return names.join(", ");
  if (productTitle) return String(productTitle).trim();
  if (businessName) return `${String(businessName).trim()} market`;
  return "Competitor research";
}
