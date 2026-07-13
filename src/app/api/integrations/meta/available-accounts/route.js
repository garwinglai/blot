/**
 * List selectable Meta ad accounts (no side effects)
 * POST /api/integrations/meta/available-accounts
 *
 * Returns the accounts stored on the integration (metadata.ad_accounts, populated
 * at connect / refresh-accounts) plus the currently-selected one, for the launch-
 * review account picker. Unlike refresh-accounts this NEVER re-selects account[0].
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function POST() {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: integration } = await supabase
      .from("user_integrations")
      .select("ad_account_id, metadata")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .maybeSingle();

    const accounts = Array.isArray(integration?.metadata?.ad_accounts)
      ? integration.metadata.ad_accounts
      : [];
    return NextResponse.json({ accounts, currentAccountId: integration?.ad_account_id || null });
  } catch (err) {
    console.error("[available-accounts] error:", err);
    return NextResponse.json({ error: "Failed to load accounts" }, { status: 500 });
  }
}
