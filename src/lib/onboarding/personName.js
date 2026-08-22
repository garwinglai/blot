/*
 * The user's own name — split, joined, and mapped onto its user_profiles
 * columns.
 *
 * Google hands us a single `full_name` (and `name`) string and NOT
 * given_name/family_name, verified against every account on file — so the split
 * happens here rather than being read off a field that is always null.
 */

/** "Austin Sheagley" -> { first: "Austin", last: "Sheagley" }. */
export function splitFullName(full) {
  if (!full || typeof full !== "string") return { first: "", last: "" };

  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: "", last: "" };
  // A one-word Google name ("Homitage", "ignite") is a first name, not a
  // surname — leave last empty rather than inventing a split.
  if (parts.length === 1) return { first: parts[0], last: "" };

  return { first: parts[0], last: parts.slice(1).join(" ") };
}

/** Never store a name we can't display — null beats an empty string. */
export function joinName(first, last) {
  const joined = [first, last]
    .map((s) => (typeof s === "string" ? s.trim() : ""))
    .filter(Boolean)
    .join(" ");
  return joined || null;
}

/**
 * The first-class user_profiles columns for a name, mirroring the survey's
 * pattern so the answer survives independently of the onboarding_state blob.
 *
 * Keyed on a non-empty first name, which is what the step requires: a save that
 * carries no name at all leaves the stored one alone, while a save that does
 * carry one may legitimately clear the last name.
 */
export function nameColumns(name) {
  if (!name || typeof name !== "object") return {};

  const first = typeof name.first === "string" ? name.first.trim() : "";
  const last = typeof name.last === "string" ? name.last.trim() : "";
  if (!first) return {};

  return { f_name: first, l_name: last || null, full_name: joinName(first, last) };
}
