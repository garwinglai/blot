/**
 * A Meta webhook said an ad's status changed or it finished publishing: check
 * review now instead of waiting for the hourly backup.
 *
 * Unlike the alert handler this is NOT tied to the auto-agent. Telling an owner
 * their ads cleared review is the promise the campaign header makes to everyone
 * who pushes, paid feature or not.
 *
 * Cheap when there is nothing to do: syncAdReviewStatus reads the owner's
 * campaigns in their review window and skips any already notified, both from the
 * database, so a ping about a long-running campaign costs no Meta call. Racing
 * pings (three ads approved at once) are settled by notifyOnce.
 */

import { ownersOf } from "@/services/alerts/webhook/handleAdObjectChange";
import { syncAdReviewStatus } from "./syncAdReview";

/** @returns {Promise<{ owners: number, approved: number }>} */
export async function handleReviewPing(admin, adAccountId, { sync = syncAdReviewStatus } = {}) {
  const owners = await ownersOf(admin, adAccountId);
  let approved = 0;
  for (const { user_id: userId, access_token: token } of owners) {
    try {
      const res = await sync(admin, userId, token, adAccountId);
      approved += res?.approved?.length || 0;
    } catch (err) {
      console.warn(`[reviewPing] ${adAccountId} for ${userId} failed:`, err?.message);
    }
  }
  return { owners: owners.length, approved };
}
