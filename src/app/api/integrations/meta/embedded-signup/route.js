/**
 * Meta Embedded Signup
 * POST /api/integrations/meta/embedded-signup
 *
 * Receives the auth code from FB.login (Facebook Login for Business),
 * exchanges it for a system-user access token, discovers the granted
 * Page / Pixel / Instagram assets, and persists everything to
 * user_integrations (one row per granted ad account).
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import {
  exchangeEmbeddedSignupCode,
  createMetaClient,
  filterAccessibleAdAccounts,
  extractGrantedBusinessIds,
} from "@/services/integrations";

export async function POST(request) {
  try {
    const { code } = await request.json().catch(() => ({}));
    if (!code) {
      return NextResponse.json({ error: "Missing code" }, { status: 400 });
    }

    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { accessToken } = await exchangeEmbeddedSignupCode(code);
    const metaClient = createMetaClient(accessToken);

    const [meData, adAccountsData, debugData, pagesData] = await Promise.all([
      metaClient.getMe(),
      metaClient.getAdAccounts(),
      metaClient.debugToken().catch(() => null),
      metaClient.getPages().catch(() => ({ data: [] })),
    ]);

    // Three-stage filter — same lenient policy as the legacy callback so we
    // never end up with an empty list when Meta returned accounts.
    const rawAdAccounts = adAccountsData.data || [];
    const grantedBusinessIds = extractGrantedBusinessIds(debugData);
    let adAccounts = [];
    if (grantedBusinessIds) {
      adAccounts = rawAdAccounts.filter(
        (a) => a?.business?.id && grantedBusinessIds.has(String(a.business.id)),
      );
    }
    if (adAccounts.length === 0) {
      adAccounts = filterAccessibleAdAccounts(rawAdAccounts);
    }
    if (adAccounts.length === 0 && rawAdAccounts.length > 0) {
      adAccounts = rawAdAccounts;
    }

    const hasAdAccounts = adAccounts.length > 0;
    const pages = pagesData.data || [];
    // Embedded Signup forces the user to pick exactly one Page in the popup, so
    // pages[0] is the chosen one in the happy path. If they have multiple
    // pages already linked, we use the first; advanced multi-page selection
    // can come later.
    const primaryPage = pages[0] || null;
    const instagramAccount = primaryPage?.instagram_business_account || null;

    // Discover the first pixel for each granted ad account in parallel.
    const pixelsByAccount = new Map();
    await Promise.all(
      adAccounts.map(async (a) => {
        try {
          const px = await metaClient.getAdAccountPixels(a.id);
          const firstPixel = px?.data?.[0];
          if (firstPixel) {
            pixelsByAccount.set(a.id, {
              pixel_id: firstPixel.id,
              pixel_name: firstPixel.name,
              pixel_status: firstPixel.last_fired_time ? "active" : "inactive",
            });
          }
        } catch { /* pixel discovery is optional */ }
      }),
    );

    // Hard-delete any existing Meta rows — a fresh Embedded Signup grant fully
    // replaces prior ones, matching the legacy callback's behavior.
    await supabase
      .from("user_integrations")
      .delete()
      .eq("user_id", user.id)
      .eq("platform", "meta");

    const sharedFields = {
      user_id: user.id,
      platform: "meta",
      platform_user_id: meData.id,
      platform_username: meData.name,
      access_token: accessToken,
      token_expires_at: null, // System-user token configured as Never Expire
      // The grant set this app's Login for Business configuration requests. Keep
      // in sync with that configuration in the Meta dashboard — pages_manage_ads
      // (create Instant Forms at push) and leads_retrieval (read the leads) must
      // be enabled there for lead campaigns, or push fails with a #200 on the Page.
      scopes: [
        "ads_management", "ads_read", "business_management",
        "pages_read_engagement", "pages_show_list", "pages_manage_ads", "leads_retrieval",
      ],
      is_active: true,
      connected_at: new Date().toISOString(),
      last_synced_at: new Date().toISOString(),
    };

    const rowsToInsert = hasAdAccounts
      ? adAccounts.map((a) => ({
          ...sharedFields,
          ad_account_id: a.id,
          metadata: {
            connection_method: "embedded_signup",
            setup_required: false,
            needs_account_selection: false,
            ad_account_name: a.name,
            ad_account_currency: a.currency,
            ad_account_status: a.account_status,
            ad_account_timezone: a.timezone_name,
            business_id: a?.business?.id || null,
            business_name: a?.business?.name || null,
            page_id: primaryPage?.id || null,
            page_name: primaryPage?.name || null,
            page_access_token: primaryPage?.access_token || null,
            instagram_id: instagramAccount?.id || null,
            instagram_username: instagramAccount?.username || null,
            all_available_accounts: adAccounts.map((x) => ({
              id: x.id, name: x.name, status: x.account_status, currency: x.currency,
            })),
            ...(pixelsByAccount.get(a.id) || {}),
          },
        }))
      : [{
          ...sharedFields,
          ad_account_id: null,
          metadata: {
            connection_method: "embedded_signup",
            setup_required: true,
            needs_account_selection: false,
            ad_accounts: [],
            page_id: primaryPage?.id || null,
            page_name: primaryPage?.name || null,
            page_access_token: primaryPage?.access_token || null,
            instagram_id: instagramAccount?.id || null,
            instagram_username: instagramAccount?.username || null,
          },
        }];

    const { error: insertError } = await supabase
      .from("user_integrations")
      .insert(rowsToInsert);

    if (insertError) {
      console.error("[Meta Embedded Signup] Insert failed:", insertError);
      return NextResponse.json({ error: "Failed to save integration" }, { status: 500 });
    }

    return NextResponse.json({
      status: hasAdAccounts ? "connected" : "setup_required",
      ad_accounts_connected: adAccounts.length,
      page_connected: !!primaryPage,
      pixel_connected: pixelsByAccount.size > 0,
      instagram_connected: !!instagramAccount,
    });
  } catch (err) {
    console.error("[Meta Embedded Signup] Error:", err);
    return NextResponse.json(
      { error: err.message || "Connection failed" },
      { status: 500 },
    );
  }
}
