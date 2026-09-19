/**
 * Advertisable Facebook Pages for one ad account.
 * GET /api/meta/pages[?adAccountId=][&pageId=] — options for the campaign
 * Identity picker (which Page + linked Instagram the ads post as). Read-only.
 * Returns the account's connected Page as the default so the picker can mark it
 * "Current", plus the Instagram account that Page's ads run from, so the
 * settings pages can name it instead of saying "whichever account is linked".
 *
 * ⚠️ PAGES BELONG TO AN AD ACCOUNT, SO THE ACCOUNT HAS TO BE NAMED. The list is
 * `/act_X/promote_pages` — the Pages THAT account may advertise. This route took
 * no account and resolved the owner's default, while a campaign runs on the
 * account pinned to its plan. An owner with several accounts was picking an
 * identity from one company's Pages for a campaign launching from another's, or
 * seeing "No advertisable Pages found" because the default account has none.
 *
 * The account that answered comes back with the Pages, so a settings page can
 * name it rather than asking again.
 */

import { NextResponse } from "next/server";
import { getMetaIntegration } from "@/lib/utils/getMetaIntegration";
import { listAdvertisablePages, fetchPageProfile } from "@/services/meta/pages";

export async function GET(request) {
  try {
    const params = new URL(request.url).searchParams;
    const adAccountId = params.get("adAccountId") || null;

    // Named account, falling back to the default — the same resolution the push
    // makes (accountRowFor). A plan pinned to an account that has since been
    // disconnected would otherwise fail here while still launching from the
    // default, so the picker would disagree with the launch.
    let { integration, error, status } = await getMetaIntegration(adAccountId);
    if (error && adAccountId) ({ integration, error, status } = await getMetaIntegration());
    if (error) return NextResponse.json({ error }, { status });

    const pages = await listAdvertisablePages(
      integration.access_token,
      integration.ad_account_id || integration.metadata?.ad_account_id || null,
    );

    // Resolved for the Page the ads will POST AS — the plan's pinned Page when
    // it has one, else the account's connected Page. Doing it for every Page in
    // the list would be one Graph call each to fill a field only one of them
    // uses. `profile` is how that Page appears on the ad, which is what the
    // preview draws; `instagram` is the account that stands in for it on
    // Instagram.
    const pageId = params.get("pageId") || integration.metadata?.page_id || null;
    const profile = await fetchPageProfile(integration.access_token, pageId);

    return NextResponse.json({
      pages,
      connectedPageId: integration.metadata?.page_id || null,
      connectedPageName: integration.metadata?.page_name || null,
      profile,
      instagram: profile?.instagram || null,
      adAccountId: integration.ad_account_id || null,
      adAccountName: integration.metadata?.ad_account_name || null,
      adAccountCurrency: integration.metadata?.ad_account_currency || null,
    });
  } catch (err) {
    console.error("[meta/pages] error:", err);
    return NextResponse.json({ error: "Failed to list Pages" }, { status: 500 });
  }
}
