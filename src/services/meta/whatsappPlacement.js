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
 * Does this Page have a WhatsApp number connected?
 *
 * ⚠️ FAILS TOWARD "NO". An unreadable answer means we cannot promise the ad can
 * run on WhatsApp, and the two mistakes are not the same size: leaving WhatsApp
 * Status out costs one placement out of thirty-one, while leaving it in when the
 * number is missing stops every ad in the campaign. So a permission error, a
 * dead network call or a field Meta stops returning all land on "exclude it".
 */
export async function pageCanRunWhatsApp(accessToken, pageId) {
  if (!accessToken || !pageId) return false;
  try {
    const res = await createMetaClient(accessToken).request(`/${pageId}`, {
      params: { fields: "whatsapp_number" },
    });
    return Boolean(res?.whatsapp_number);
  } catch (e) {
    console.warn("[pageCanRunWhatsApp] could not read the Page's WhatsApp number:", e.message);
    return false;
  }
}

/**
 * The same answer for several Pages at once, as `{ [pageId]: boolean }`.
 *
 * One batched Graph call, because the plan brief asks this while rendering and a
 * request per Page would show up as a slow placements row. Fails toward "no" the
 * same way, per Page and for the whole call.
 */
export async function pagesCanRunWhatsApp(accessToken, pageIds = []) {
  const ids = [...new Set((pageIds || []).filter((id) => typeof id === "string" && id))];
  if (!accessToken || ids.length === 0) return {};
  const none = Object.fromEntries(ids.map((id) => [id, false]));
  try {
    const res = await createMetaClient(accessToken).request("/", {
      params: { ids: ids.join(","), fields: "whatsapp_number" },
    });
    return Object.fromEntries(ids.map((id) => [id, Boolean(res?.[id]?.whatsapp_number)]));
  } catch (e) {
    console.warn("[pagesCanRunWhatsApp] could not read WhatsApp numbers:", e.message);
    return none;
  }
}
