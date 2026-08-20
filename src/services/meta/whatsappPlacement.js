/**
 * Whether this Page can run Meta's WhatsApp placements — and the placement list
 * to send when it can't.
 *
 * ## The bug this exists for
 *
 * Blot sent NO `publisher_platforms`, which is Advantage+ Placements (automatic)
 * and is Meta's own recommendation. That was right for years. Meta has since
 * added **WhatsApp Status** to the automatic set, and an ad served there needs a
 * WhatsApp number connected to the Page or the Instagram account. An advertiser
 * without one gets, on EVERY ad in the campaign:
 *
 *   WhatsApp number required: Reconnect your WhatsApp number to your Facebook
 *   Page or Instagram account to run this ad. (#2446880)
 *
 * ⚠️ AND NOTHING IN THE API SAYS SO. `issues_info` and `ad_review_feedback` come
 * back empty on the ad, the ad set and the campaign. The error exists only in
 * Ads Manager, next to a red stop icon on every ad, which is where the owner
 * meets it — after a successful push, on a screen Blot doesn't own. It reads as
 * Blot having broken their campaign.
 *
 * The proof it is the placement and not the creative: ask Meta to describe the
 * ad set's own placements (`/{adset}/targetingsentencelines`) and "WhatsApp
 * Status" is in the list it reads back.
 *
 * ## ⚠️ THERE IS NO "AUTOMATIC MINUS WHATSAPP"
 *
 * Probed on a live account: `whatsapp_positions: []` and
 * `excluded_publisher_platforms: ["whatsapp"]` are both accepted by the API and
 * then silently dropped — they do not come back on a read. `whatsapp` alone is
 * refused outright ("To use the WhatsApp Status placement, you'll need to
 * include Instagram Stories"). The only way to leave WhatsApp out is to name the
 * platforms that stay, which is what manual placements is.
 *
 * ⚠️ WHICH MEANS THE AD SET IS NO LONGER ADVANTAGE+ PLACEMENTS. Advantage+ is
 * all-or-nothing — name one platform and Meta calls it Manual, and Ads Manager
 * says so. Anything Blot shows the owner has to use that word too; "Advantage+
 * minus WhatsApp" is a mode Meta does not have.
 *
 * The delivery cost is nonetheless small, but only because the list below is COMPLETE.
 * Measured against a live account with `/{adset}/targetingsentencelines`, which
 * makes Meta name every placement it would actually use: automatic gives 31, and
 * these give 30. The single one missing is WhatsApp Status, which is the one the
 * account cannot serve anyway.
 *
 * ⚠️ SO A MISSING PLATFORM HERE IS A SILENT LOSS OF REACH. The first cut left
 * `threads` off and quietly dropped Threads feed as well — an entire surface
 * gone, with nothing anywhere to say so. Any new Meta platform has to be added
 * here or it stops being served the moment this branch fires. Re-measure with
 * targetingsentencelines rather than reasoning about it.
 */

import { createMetaClient } from "@/services/integrations/meta";

/**
 * Every platform Meta serves except WhatsApp. Positions are deliberately left
 * unset so Meta still picks freely inside each one.
 *
 * `oculus` is accepted by the API and left out on purpose: adding it changed the
 * placement count not at all, so it is a platform this account never serves and
 * naming it would only suggest otherwise.
 */
export const PLATFORMS_WITHOUT_WHATSAPP = ["facebook", "instagram", "audience_network", "messenger", "threads"];

/**
 * ⚠️⚠️ WE CANNOT DETECT THIS. READ BEFORE TOUCHING THE CALLERS.
 *
 * The first version of this file asked the Page for `whatsapp_number` and read a
 * missing value as "no number". Probed properly on 2026-08-19, with both a user
 * token and a Page token: the field is **absent from the response entirely** —
 * `?fields=name` comes back, `?fields=whatsapp_number` returns `{id}` and
 * nothing else. Not null. Absent. Our permission set cannot see it.
 *
 * So that check answered "no WhatsApp" for EVERY account including ones that
 * have a number, and every campaign would have left Advantage+ placements
 * forever on the strength of a field we never actually read. The bug was found
 * by the owner asking whether a WhatsApp number was really required, which is
 * the question the check had quietly assumed the answer to.
 *
 * Until there is a signal we can trust — a Page permission that returns the
 * field, or the owner telling us — this is a STATED value, not a detected one,
 * and `resolveWhatsAppPlacement` takes it from the caller rather than inventing
 * it. Anything that claims to detect it is wrong.
 *
 * ## What is still solid, and what is not
 *
 * SOLID: WhatsApp Status is in the automatic placement set — Meta says so itself
 * via `/{adset}/targetingsentencelines`. There is no automatic-minus-one.
 * Excluding it means naming the other platforms, which is Manual placements.
 *
 * ⚠️ NOT PROVEN: that excluding it clears the "#2446880 WhatsApp number required"
 * error. Meta reports that error NOWHERE in the API — `issues_info` and
 * `ad_review_feedback` are empty, and creating the ad with
 * `execution_options: ["validate_only"]` comes back clean on automatic
 * placements. It exists only in Ads Manager. The one available proof is a human
 * looking at the screen after the change.
 */

/**
 * The placements to send, given what we know about WhatsApp on this Page.
 *
 * @param {boolean|null} pageHasWhatsApp — `true` the owner told us there is a
 *   number, `false` they told us there isn't, `null` nobody knows. ⚠️ There is
 *   no fourth option where Blot works it out for itself; see above.
 * @returns {{ publisherPlatforms: string[]|null, mode: "advantage_plus"|"manual", reason: string }}
 *   `publisherPlatforms: null` means send nothing, which IS Advantage+.
 */
export function resolveWhatsAppPlacement(pageHasWhatsApp = null) {
  if (pageHasWhatsApp === true) {
    return {
      publisherPlatforms: null,
      mode: "advantage_plus",
      reason: "Your Page can serve WhatsApp, so Meta picks freely across every placement.",
    };
  }
  if (pageHasWhatsApp === false) {
    return {
      publisherPlatforms: PLATFORMS_WITHOUT_WHATSAPP,
      mode: "manual",
      reason: "Your Page has no WhatsApp number, and Meta blocks an ad it can't deliver on WhatsApp Status. "
        + "Blot names the other 30 placements instead.",
    };
  }
  // ⚠️ UNKNOWN KEEPS ADVANTAGE+, which is the opposite of what the first cut
  // did. Leaving Advantage+ is a mode change on every campaign Blot runs, and
  // making it on a guess — one this file has already proved it cannot make — is
  // worse than the error it was avoiding, which affects only accounts that
  // genuinely have no number and is visible the moment they open Ads Manager.
  return {
    publisherPlatforms: null,
    mode: "advantage_plus",
    reason: "Advantage+ placements so Meta delivers wherever it converts.",
  };
}
