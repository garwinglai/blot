/**
 * Meta OAuth Callback
 * GET /api/integrations/meta/callback
 * 
 * Handles the OAuth callback from Meta, exchanges code for tokens,
 * and stores the integration in the database
 */

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getAuthUser } from "@/lib/utils/withAuth";
import {
  exchangeCodeForToken,
  getLongLivedToken,
  createMetaClient,
  filterAccessibleAdAccounts,
  extractGrantedBusinessIds,
} from "@/services/integrations";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const error = searchParams.get("error");
  const errorReason = searchParams.get("error_reason");

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL;

  try {
    // Handle OAuth errors (user denied, etc.)
    if (error) {
      console.error("[Meta Callback] OAuth error:", error, errorReason);
      return NextResponse.redirect(
        new URL(`/settings/oauth-callback?error=meta_denied&message=${errorReason || error}`, baseUrl)
      );
    }

    // Validate required params
    if (!code || !state) {
      return NextResponse.redirect(
        new URL("/settings/oauth-callback?error=meta_invalid_callback", baseUrl)
      );
    }

    // Validate CSRF state token
    const cookieStore = await cookies();
    const storedState = cookieStore.get("meta_oauth_state")?.value;

    if (!storedState || storedState !== state) {
      console.error("[Meta Callback] State mismatch");
      return NextResponse.redirect(
        new URL("/settings/oauth-callback?error=meta_state_mismatch", baseUrl)
      );
    }

    // Clear the state cookie
    cookieStore.delete("meta_oauth_state");

    // Get authenticated user
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.redirect(new URL("/settings/oauth-callback?error=unauthorized", baseUrl));
    }

    // Exchange code for short-lived token
    const shortLived = await exchangeCodeForToken(code, baseUrl);

    // Exchange for long-lived token (60 days)
    const longLived = await getLongLivedToken(shortLived.accessToken);

    // Get user info, ad accounts, and the per-account OAuth grant set. The
    // grant set (from /debug_token.granular_scopes) is the only reliable
    // signal for which accounts the user actually selected in the consent
    // screen; /me/adaccounts returns everything their Business Manager role
    // can see, ignoring the partial OAuth grant.
    const metaClient = createMetaClient(longLived.accessToken);
    const [meData, adAccountsData, debugData] = await Promise.all([
      metaClient.getMe(),
      metaClient.getAdAccounts(),
      metaClient.debugToken().catch(() => null), // non-fatal — we fall back to tasks filter
    ]);

    // Three-stage filter chain. Each stage is more lenient than the previous.
    // Never end up with an empty list when Meta returned accounts — that leaves
    // the user trapped in the "setup required" state despite having granted
    // access. It's better to show more accounts than the user expected than
    // to show none and lock them out.
    //
    //   Stage 1: cross-ref each ad account's business.id against the granted
    //            Business Manager IDs from /debug_token's granular_scopes.
    //            Only applies when Meta returned business_management.target_ids
    //            AND at least one ad account matches one of those businesses.
    //   Stage 2: /me/adaccounts tasks field — ADVERTISE/MANAGE permission.
    //   Stage 3: raw accounts — last resort, no filter.
    const rawAdAccounts = adAccountsData.data || [];
    const grantedBusinessIds = extractGrantedBusinessIds(debugData);
    let adAccounts = [];
    let filterStage = "empty";

    if (grantedBusinessIds) {
      const businessFiltered = rawAdAccounts.filter(
        (a) => a?.business?.id && grantedBusinessIds.has(String(a.business.id)),
      );
      if (businessFiltered.length > 0) {
        adAccounts = businessFiltered;
        filterStage = "business_grant";
      }
    }
    if (adAccounts.length === 0) {
      const tasksFiltered = filterAccessibleAdAccounts(rawAdAccounts);
      if (tasksFiltered.length > 0) {
        adAccounts = tasksFiltered;
        filterStage = "tasks";
      }
    }
    if (adAccounts.length === 0 && rawAdAccounts.length > 0) {
      adAccounts = rawAdAccounts;
      filterStage = "raw_fallback";
    }

    // Diagnostic — surfaces in server logs so we can see why filters behaved
    // unexpectedly. Safe to keep: no PII, just counts + IDs that appear in
    // the UI anyway.
    console.log("[Meta Callback] filter result:", {
      stage: filterStage,
      raw_count: rawAdAccounts.length,
      final_count: adAccounts.length,
      granted_business_ids: grantedBusinessIds ? Array.from(grantedBusinessIds) : null,
      raw_accounts: rawAdAccounts.map((a) => ({ id: a.id, business_id: a.business?.id || null })),
      debug_token_granular: debugData?.data?.granular_scopes || null,
    });

    const hasAdAccounts = adAccounts.length > 0;

    // Calculate token expiration
    const expiresAt = new Date();
    expiresAt.setSeconds(expiresAt.getSeconds() + longLived.expiresIn);

    // Look up prior pixel selections (keyed by ad_account_id) so we can
    // preserve per-account pixels across reconnects.
    const { data: priorRows } = await supabase
      .from("user_integrations")
      .select("id, ad_account_id, metadata")
      .eq("user_id", user.id)
      .eq("platform", "meta");
    const priorPixelByAccount = new Map();
    for (const row of priorRows || []) {
      if (row.ad_account_id && row.metadata?.pixel_id) {
        priorPixelByAccount.set(row.ad_account_id, {
          pixel_id: row.metadata.pixel_id,
          pixel_name: row.metadata.pixel_name,
          pixel_status: row.metadata.pixel_status,
        });
      }
    }

    // Hard-delete any existing Meta rows for this user — a fresh OAuth grant
    // fully replaces prior ones. This matches /select-accounts' old behavior
    // and keeps the integration list consistent with what Meta just granted.
    if ((priorRows || []).length > 0) {
      await supabase
        .from("user_integrations")
        .delete()
        .eq("user_id", user.id)
        .eq("platform", "meta");
    }

    // Build one integration row per granted ad account. No selector needed —
    // if the user granted it in the Meta OAuth consent screen, they meant to
    // connect it. When the user has zero ad accounts on Facebook, we still
    // insert one row so the UI shows "connected — no ad accounts" and can
    // walk them through Events Manager setup.
    const sharedFields = {
      user_id: user.id,
      platform: "meta",
      platform_user_id: meData.id,
      platform_username: meData.name,
      access_token: longLived.accessToken,
      token_expires_at: expiresAt.toISOString(),
      scopes: ["ads_management", "ads_read", "business_management"],
      is_active: true,
      connected_at: new Date().toISOString(),
      last_synced_at: new Date().toISOString(),
    };

    const rowsToInsert = hasAdAccounts
      ? adAccounts.map((a) => ({
          ...sharedFields,
          ad_account_id: a.id,
          metadata: {
            setup_required: false,
            needs_account_selection: false,
            ad_account_name: a.name,
            ad_account_currency: a.currency,
            ad_account_status: a.account_status,
            all_available_accounts: adAccounts.map((x) => ({
              id: x.id, name: x.name, status: x.account_status, currency: x.currency,
            })),
            // Preserve per-account pixel if the user had one before this reconnect.
            ...(priorPixelByAccount.get(a.id) || {}),
          },
        }))
      : [{
          ...sharedFields,
          ad_account_id: null,
          metadata: {
            setup_required: true,
            needs_account_selection: false,
            ad_accounts: [],
          },
        }];

    const { error: insertError } = await supabase
      .from("user_integrations")
      .insert(rowsToInsert);

    if (insertError) {
      console.error("[Meta Callback] Failed to save integration:", insertError);
      return NextResponse.redirect(
        new URL("/settings/oauth-callback?error=meta_save_failed", baseUrl)
      );
    }

    // One status signal now: connected (any granted accounts) or
    // setup_required (no granted accounts). No more select_account — Meta's
    // OAuth consent screen already asked the user which accounts to share.
    const redirectUrl = hasAdAccounts
      ? "/settings/oauth-callback?integration=meta&status=connected"
      : "/settings/oauth-callback?integration=meta&status=setup_required";

    return NextResponse.redirect(new URL(redirectUrl, baseUrl));
  } catch (err) {
    console.error("[Meta Callback] Unexpected error:", err);
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL;
    return NextResponse.redirect(
      new URL(`/settings/oauth-callback?error=meta_callback_failed&message=${encodeURIComponent(err.message)}`, baseUrl)
    );
  }
}
