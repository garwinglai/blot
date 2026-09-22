/**
 * Flatten the user's saved customer lists into the individual Meta audiences an
 * ad set can target or exclude. Each list yields up to three real audience
 * objects Meta created at upload time:
 *   - past_customers_audience_id  → the uploaded list itself (retarget / suppress)
 *   - lookalike_audience_id       → a 1% lookalike (prospecting)
 *   - value_based_audience_id     → a value-based lookalike seed (rare)
 *
 * Lists still matching (pending_meta) have null IDs — we skip those, since Meta
 * would reject an ad set that references an audience that doesn't exist yet.
 *
 * Returns [{ id, label, listName, kind }] deduped by id.
 */
export function flattenCustomAudienceOptions(lists) {
  const out = [];
  const seen = new Set();
  for (const list of Array.isArray(lists) ? lists : []) {
    const name = list?.name || "Customer list";
    const add = (id, kind, suffix) => {
      if (!id || seen.has(id)) return;
      seen.add(id);
      out.push({ id: String(id), label: suffix ? `${name} · ${suffix}` : name, listName: name, kind });
    };
    add(list?.past_customers_audience_id, "customers", "customers");
    add(list?.lookalike_audience_id, "lookalike", "lookalike");
    add(list?.value_based_audience_id, "value", "value-based");
  }
  return out;
}

/** Count-only summary for the ad-set card (no list labels needed). */
export function customAudiencesSummary(adSet) {
  const t = adSet?.targeting || {};
  const inc = Array.isArray(t.custom_audiences) ? t.custom_audiences.length : 0;
  const exc = Array.isArray(t.excluded_custom_audiences) ? t.excluded_custom_audiences.length : 0;
  if (!inc && !exc) return "None";
  const parts = [];
  if (inc) parts.push(`${inc} targeted`);
  if (exc) parts.push(`${exc} excluded`);
  return parts.join(" · ");
}

/**
 * The two halves, separately.
 *
 * ⚠️ TARGETING A LIST AND EXCLUDING ONE ARE DIFFERENT DECISIONS AND META TREATS THEM
 * DIFFERENTLY — under Advantage+ a targeted list is a hint it can go past, while an excluded
 * list is always obeyed. One row reading "2 targeted · 1 excluded" made the reliable half
 * and the suggestible half look like one setting, and it hid the exclusion, which is the one
 * an owner actually has to keep current as their customer list grows.
 */
export function customAudiencesTargetedSummary(adSet) {
  const list = adSet?.targeting?.custom_audiences;
  const n = Array.isArray(list) ? list.length : 0;
  return n ? `${n} targeted` : "None";
}

export function customAudiencesExcludedSummary(adSet) {
  const list = adSet?.targeting?.excluded_custom_audiences;
  const n = Array.isArray(list) ? list.length : 0;
  return n ? `${n} excluded` : "None";
}
