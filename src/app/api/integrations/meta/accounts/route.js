/**
 * Get Connected Meta Ad Accounts
 * GET /api/integrations/meta/accounts
 *
 * Returns all Meta ad accounts connected by the current user, the default first,
 * each marked `isDefault`. The Campaigns panel opens on the default and the
 * default-account modal pre-selects it. `defaultAccountId` is the account every
 * unscoped read resolves to (defaultAdAccount.js), so a list with no marked
 * default still names the one Blot is using.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { rowsForUser } from "@/lib/ads/pixel/pixelIntegrationRows";
import { metaAccountsPayload, META_ACCOUNT_COLUMNS } from "@/lib/ads/meta/metaAccountsPayload";

export async function GET() {
  try {
    const { user, error: authError, supabase } = await getAuthUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: rows, error: fetchError } = await rowsForUser(supabase, user.id, META_ACCOUNT_COLUMNS);

    if (fetchError) {
      console.error("[Meta Accounts] Fetch error:", fetchError);
      return NextResponse.json(
        { error: "Failed to fetch accounts" },
        { status: 500 }
      );
    }

    return NextResponse.json(metaAccountsPayload(rows));
  } catch (err) {
    console.error("[Meta Accounts] Unexpected error:", err);
    return NextResponse.json(
      { error: "Failed to fetch Meta accounts" },
      { status: 500 }
    );
  }
}
