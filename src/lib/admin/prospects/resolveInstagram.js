/**
 * Fill in the Instagram handles the Ad Library does not carry. Opt-in: this is
 * the only part of the prospects feature that spends a call per business.
 *
 * The free handle from the ad payload covers few advertisers and misattributes
 * some to creators. adLibrary/search/companies is the only source that reliably
 * knows a business's Instagram, at one call per name.
 *
 * ⚠️ The companies endpoint is a fuzzy name match and the first hit is often
 * wrong. searchCompanies' own docs record "Bloom" returning Bloomberg. So the
 * page_id we already hold from the sweep is the arbiter: we take the candidate
 * whose page_id matches, and if none does we take nothing rather than attach a
 * stranger's Instagram to a business we are about to message.
 */

import { searchCompanies } from "@/services/scrapeCreators/adLibrary";
import { listMissingInstagram, setInstagram } from "./prospectStore";

/** Businesses resolved per request — each is one paid call at ~2-4s. */
const PER_BATCH = 8;

/**
 * @param {string} listId — resolve only businesses in this list
 * @param {number} limit — how many to attempt this batch
 * @returns {Promise<{attempted, resolved, remaining}>}
 */
export async function resolveInstagramBatch(listId, limit = PER_BATCH) {
  const pending = await listMissingInstagram(listId, Math.min(limit, PER_BATCH));
  let resolved = 0;

  for (const row of pending) {
    let candidates = [];
    try {
      candidates = await searchCompanies({ query: row.page_name, limit: 8 });
    } catch (err) {
      console.error(`[prospects] resolve "${row.page_name}" failed:`, err?.message);
      continue;
    }
    // page_id, not name similarity, decides. A name match on a fuzzy endpoint is
    // exactly how you end up messaging a different company with the same word.
    const hit = candidates.find((c) => String(c.page_id) === String(row.page_id));
    if (!hit?.instagram_handle) {
      // ⚠️ Mark it checked, or the next batch re-buys the same empty answer
      // forever and the queue never drains. "" is "we looked and there is none",
      // which is different from NULL ("not looked at yet").
      await setInstagram(row.page_id, "", "companies_none");
      continue;
    }
    await setInstagram(row.page_id, hit.instagram_handle.replace(/^@/, "").toLowerCase(), "companies");
    resolved++;
  }

  const remaining = (await listMissingInstagram(listId, 1)).length;
  return { attempted: pending.length, resolved, remaining: remaining > 0 };
}
