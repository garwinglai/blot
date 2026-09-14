/** Persist an outreach checkbox. Secret key only, behind requireAdmin(). */

import { createAdminClient } from "@/services/database/admin";
import { raise } from "./setupError";
import { nextContactState, CONTACT_FIELDS } from "./contactState";

/**
 * @param {string} pageId
 * @param {string} field — must be one of CONTACT_FIELDS
 * @param {boolean} value
 * @returns {Promise<Object>} the row's new contact columns, for the UI to trust
 */
export async function setContact(pageId, field, value) {
  // ⚠️ Allow-listed, not forwarded. This value names a column in an UPDATE; a
  // free-form field would let a caller write page_likes or instagram_handle
  // through the checkbox endpoint.
  if (!CONTACT_FIELDS.has(field)) throw new Error(`Not a contact field: ${field}`);

  const db = createAdminClient();
  const { data: row, error: readErr } = await db
    .from("prospect_businesses")
    .select("contacted, contacted_at, contacted_linkedin, contacted_instagram, contacted_tiktok, replied, replied_at")
    .eq("page_id", pageId)
    .single();
  if (readErr) raise(readErr, "setContact");

  const patch = nextContactState(row, field, Boolean(value));
  const { data, error } = await db
    .from("prospect_businesses")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("page_id", pageId)
    .select("contacted, contacted_at, contacted_linkedin, contacted_instagram, contacted_tiktok, replied, replied_at")
    .single();
  if (error) raise(error, "setContact");
  return data;
}
