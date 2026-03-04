/**
 * Select Meta Ad Account
 * POST /api/integrations/meta/select-account
 *
 * Allows users to select which ad account to use with Blot
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { detectPixelStatus } from "@/services/meta/pixel";

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { adAccountId } = await request.json();

    if (!adAccountId) {
      return NextResponse.json(
        { error: "Ad account ID is required" },
        { status: 400 }
      );
    }

    // Get current integration
    const { data: integration, error: fetchError } = await supabase
      .from("user_integrations")
      .select("*")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .single();

    if (fetchError || !integration) {
      return NextResponse.json(
        { error: "Meta integration not found" },
        { status: 404 }
      );
    }

    // Verify the selected account is in the user's available accounts
    const availableAccounts = integration.metadata?.ad_accounts || [];
    const selectedAccount = availableAccounts.find((a) => a.id === adAccountId);

    if (!selectedAccount) {
      return NextResponse.json(
        { error: "Invalid ad account selection" },
        { status: 400 }
      );
    }

    // Detect pixel status for the selected account
    const pixelStatus = await detectPixelStatus(integration.access_token, adAccountId);

    // Update the integration with the selected account
    const { error: updateError } = await supabase
      .from("user_integrations")
      .update({
        ad_account_id: adAccountId,
        metadata: {
          ...integration.metadata,
          setup_required: false,
          needs_account_selection: false,
          selected_account_name: selectedAccount.name,
          pixel_status: pixelStatus,
        },
      })
      .eq("id", integration.id);

    if (updateError) {
      console.error("[Select Account] Update error:", updateError);
      return NextResponse.json(
        { error: "Failed to save selection" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      adAccountId,
      adAccountName: selectedAccount.name,
    });
  } catch (err) {
    console.error("[Select Account] Unexpected error:", err);
    return NextResponse.json(
      { error: "Failed to select ad account" },
      { status: 500 }
    );
  }
}
