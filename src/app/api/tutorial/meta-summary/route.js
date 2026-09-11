/**
 * GET /api/tutorial/meta-summary — what Blot found on the ad account it was just
 * given: the pixel, and how many campaigns are already there.
 *
 * The welcome tutorial's last real step opens with this. "Meta is connected"
 * is a status message; "Meta is connected, your pixel is Blot Store Pixel, and
 * you have 12 campaigns I can read" is Blot demonstrating that connecting it
 * bought them something — which is the only argument for the step they just did.
 *
 * ⚠️ ITS OWN ROUTE, NOT A FIELD ON /api/tutorial, BECAUSE THAT ONE POLLS. The
 * tutorial route revalidates every four seconds while the Meta step is open and
 * on every window focus for the rest of the walkthrough. Hanging a Meta API call
 * off it would spend the account's rate limit on a question whose answer changes
 * about once. This is fetched once, on the step that shows it.
 *
 * ⚠️ IT NEVER FAILS THE STEP. Meta being slow, rate-limited, or missing a pixel
 * are all ordinary, and none of them is a reason to stop the tutorial: the step
 * degrades to its plain copy. Every branch returns 200 with nulls.
 */

import { NextResponse } from "next/server";
import { getMetaIntegration } from "@/lib/utils/getMetaIntegration";
import { getCampaigns } from "@/services/meta";

const EMPTY = { connected: false, pixelName: null, campaignCount: null, campaigns: [] };

/**
 * How many campaigns get named before the step turns into a list nobody reads.
 * The count is always exact; this only caps the names shown.
 */
const NAME_LIMIT = 5;

export async function GET() {
  const { integration, error, supabase, user } = await getMetaIntegration();
  if (error || !integration?.ad_account_id) return NextResponse.json(EMPTY);

  /**
   * The pixel, preferring the row we are about to report campaigns from.
   *
   * ⚠️ IT LOOKS PAST THAT ROW, BECAUSE THERE IS ONE META ROW PER AD ACCOUNT AND
   * THE PIXEL IS NOT NECESSARILY ON THIS ONE. getMetaIntegration takes
   * `integrations[0]` from an unordered query, while select-pixel deliberately
   * writes the pixel to whichever row's ad account actually OWNS it — so on a
   * multi-account connection those two are routinely different rows, and reading
   * only this one told owners with a working pixel that they had none.
   *
   * ⚠️ A FALLBACK, NOT A MERGE. The row's own pixel always wins when it has one,
   * so a single-account connection (almost everybody) behaves exactly as before.
   * The fallback only answers the question this step is really asking — "is there
   * a pixel on this connection" — instead of failing it on an arbitrary pick.
   *
   * Falls back to the row itself if the lookup is unavailable: a missing client
   * must not turn a real pixel into a claim that there is none.
   */
  let pixelName = integration.metadata?.pixel_name || null;
  if (!pixelName && supabase && user) {
    const { data: rows } = await supabase
      .from("user_integrations")
      .select("metadata")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .eq("is_active", true);
    pixelName = (rows || []).map((r) => r.metadata?.pixel_name).find(Boolean) || null;
  }

  /**
   * ⚠️ EVERY CONNECTED AD ACCOUNT, NOT `integrations[0]`. There is ONE
   * user_integrations ROW PER AD ACCOUNT (see the multi-account model), and
   * getMetaIntegration returns the first row of an unordered query — so an owner
   * who connected a business with several ad accounts had their campaigns counted
   * on whichever one Postgres happened to return first. Connect Meta, have twelve
   * live campaigns, and be told none were detected. The pixel lookup right above
   * already works around exactly this; the count did not.
   *
   * ⚠️ THE ACCOUNTS ARE READ CONCURRENTLY AND A FAILURE IS PER ACCOUNT. One slow
   * or rate-limited account must not erase the campaigns on the others, so each
   * settles on its own and only a total absence of answers stays null.
   */
  const accounts = [];
  if (supabase && user) {
    const { data: rows } = await supabase
      .from("user_integrations")
      .select("access_token, ad_account_id, metadata")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .eq("is_active", true);
    for (const row of rows || []) {
      if (!row.ad_account_id || row.metadata?.setup_required) continue;
      if (accounts.some((a) => a.ad_account_id === row.ad_account_id)) continue;
      accounts.push(row);
    }
  }
  // The row we already hold is the fallback when the lookup is unavailable, so a
  // missing client degrades to the old single-account behaviour rather than to
  // "no campaigns".
  if (!accounts.length) accounts.push(integration);

  // ⚠️ CAPPED, BECAUSE THIS IS ONE CALL PER ACCOUNT ON A ROUTE THE WALKTHROUGH
  // WAITS FOR. Past a handful the question is answered either way.
  const ACCOUNT_LIMIT = 5;
  const settled = await Promise.allSettled(
    accounts.slice(0, ACCOUNT_LIMIT).map((a) =>
      // The shared default status filter is the live account with archived and
      // deleted left out, which is the honest answer to "what have you got".
      getCampaigns(a.access_token || integration.access_token, a.ad_account_id)),
  );

  let campaignCount = null;
  let named = [];
  for (const result of settled) {
    if (result.status !== "fulfilled" || !Array.isArray(result.value)) {
      // A count we could not get is null, never zero. "No campaigns yet" is a
      // claim about their account, and making it because Meta timed out would be
      // Blot confidently telling someone their work does not exist.
      if (result.status === "rejected") {
        console.warn("[tutorial] meta campaign count failed:", result.reason?.message);
      }
      continue;
    }
    campaignCount = (campaignCount || 0) + result.value.length;
    // ⚠️ NAMES, NOT THE WHOLE CAMPAIGN. getCampaigns returns each campaign with
    // its insights attached, and nothing here has a use for an account's spend
    // history. The count above is always exact; this only caps what is named.
    for (const c of result.value) {
      if (named.length >= NAME_LIMIT) break;
      named.push({
        id: c.id,
        name: c.name || "Untitled campaign",
        status: c.effective_status || c.status || null,
      });
    }
  }

  return NextResponse.json({ connected: true, pixelName, campaignCount, campaigns: named });
}
