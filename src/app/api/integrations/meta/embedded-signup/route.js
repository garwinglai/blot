/**
 * Meta Embedded Signup
 * POST /api/integrations/meta/embedded-signup
 *
 * Receives the auth code from FB.login (Facebook Login for Business),
 * exchanges it for a system-user access token, discovers the granted
 * Page / Pixel / Instagram assets, and persists everything to
 * user_integrations (one row per granted ad account).
 *
 * ⚠️ The owner's default account and pixel are NOT decided here. The client opens
 * the default-account and default-pixel modals straight after this returns. This
 * route only carries over earlier picks and fills in single-answer cases. See
 * connectRows.js.
 */

import { NextResponse, after } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { exchangeEmbeddedSignupCode, createMetaClient } from "@/services/integrations";
import { getPixelsForAdAccount } from "@/services/meta/pixel";
import {
  filterGrantedAdAccounts, priorChoicesByAccount, defaultAccountIdAfterConnect, accountChoiceFields,
} from "@/services/integrations/meta/connectRows";
import { rowsForUser } from "@/lib/ads/pixel/pixelIntegrationRows";
import { metaAccountsPayload, META_ACCOUNT_COLUMNS } from "@/lib/ads/meta/metaAccountsPayload";
import { connectAccountsForWebhooks } from "@/services/integrations/meta/webhookSubscription";
import { createAdminClient } from "@/services/database/admin";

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

    const adAccounts = filterGrantedAdAccounts(adAccountsData.data, debugData);
    const hasAdAccounts = adAccounts.length > 0;
    const pages = pagesData.data || [];
    // Embedded Signup forces the user to pick exactly one Page in the popup, so
    // pages[0] is the chosen one in the happy path. If they have multiple
    // pages already linked, we use the first; advanced multi-page selection
    // can come later.
    const primaryPage = pages[0] || null;
    const instagramAccount = primaryPage?.instagram_business_account || null;

    // Each account's pixels, so a pixel is only saved when there is one answer.
    // null means the listing failed, which keeps an earlier pick rather than dropping it.
    const pixelsByAccount = new Map();
    await Promise.all(
      adAccounts.map(async (a) => {
        const pixels = await getPixelsForAdAccount(accessToken, a.id).catch(() => null);
        pixelsByAccount.set(a.id, pixels);
      }),
    );

    // Read the owner's earlier picks before the rows holding them are replaced.
    const { data: priorRows } = await supabase
      .from("user_integrations")
      .select("ad_account_id, metadata")
      .eq("user_id", user.id)
      .eq("platform", "meta");
    const priorChoices = priorChoicesByAccount(priorRows);
    const defaultAccountId = defaultAccountIdAfterConnect(adAccounts, priorChoices);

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
            ...accountChoiceFields({
              accountId: a.id,
              defaultAccountId,
              prior: priorChoices.get(a.id),
              pixels: pixelsByAccount.get(a.id),
            }),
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

    const { data: insertedRows, error: insertError } = await supabase
      .from("user_integrations")
      .insert(rowsToInsert)
      .select("id, ad_account_id, access_token, metadata");

    if (insertError) {
      console.error("[Meta Embedded Signup] Insert failed:", insertError);
      return NextResponse.json({ error: "Failed to save integration" }, { status: 500 });
    }

    // Connect each ad account so Meta sends its webhooks (rejected ads, delivery stopped).
    // After the response, so connecting Meta never waits on it, and fail-soft per account.
    // A reconnect re-creates these rows, so this runs on every connect.
    after(() => connectAccountsForWebhooks(createAdminClient(), insertedRows || [])
      .catch((err) => console.warn("[Meta Embedded Signup] webhook connect failed:", err?.message)));

    // The saved rows, read back the way GET /accounts reads them, so the default-account
    // dialog opens off this response instead of waiting on a second request. Left out
    // when the read fails, and the dialog fetches the list itself.
    const { data: savedRows, error: readError } = await rowsForUser(supabase, user.id, META_ACCOUNT_COLUMNS);

    return NextResponse.json({
      status: hasAdAccounts ? "connected" : "setup_required",
      ad_accounts_connected: adAccounts.length,
      default_ad_account_id: defaultAccountId,
      page_connected: !!primaryPage,
      instagram_connected: !!instagramAccount,
      accounts: readError ? null : metaAccountsPayload(savedRows),
    });
  } catch (err) {
    console.error("[Meta Embedded Signup] Error:", err);
    return NextResponse.json(
      { error: err.message || "Connection failed" },
      { status: 500 },
    );
  }
}
