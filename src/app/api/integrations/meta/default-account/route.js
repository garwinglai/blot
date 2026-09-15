/**
 * Set the owner's default Meta ad account
 * POST /api/integrations/meta/default-account  { adAccountId }
 *
 * Opened right after connecting Meta when several accounts were granted, and from
 * the Meta card in Integrations. The default is what every read without a more
 * specific account uses: chat, the strategist, the Campaigns panel and push for a
 * plan that names no account. See defaultAdAccount.js.
 *
 * ⚠️ The pixel belongs to the account, so the client opens the default-pixel modal
 * next. Nothing here clears or moves a pixel.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { rememberDefaultAdAccount } from "@/lib/ads/meta/resolveAdAccount";

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { adAccountId } = await request.json().catch(() => ({}));
    if (!adAccountId || typeof adAccountId !== "string") {
      return NextResponse.json({ error: "Pick an ad account" }, { status: 400 });
    }

    // Only an account on one of the owner's own rows can become the default.
    const result = await rememberDefaultAdAccount({ supabase, userId: user.id, adAccountId });
    if (!result.saved) {
      if (result.reason === "unknown_account") {
        return NextResponse.json({ error: "That ad account is not connected" }, { status: 400 });
      }
      console.error("[default-account] save failed:", result.reason);
      return NextResponse.json({ error: "Could not save your default account" }, { status: 500 });
    }

    return NextResponse.json({ success: true, adAccountId });
  } catch (err) {
    console.error("[default-account] error:", err);
    return NextResponse.json({ error: "Could not save your default account" }, { status: 500 });
  }
}
