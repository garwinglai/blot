/**
 * DELETE /api/account/delete — end the subscription, then delete the account.
 *
 * ⚠️ Order matters. Deleting the auth user first would orphan a live Stripe
 * subscription: it would keep invoicing a customer who no longer has an account
 * to cancel from, and the invoice.paid webhook would keep firing against a user
 * id that no longer resolves. So Stripe is stopped first, and a failure there
 * aborts the deletion rather than proceeding into that state.
 */

import { NextResponse } from "next/server";
import { createClient } from "@/services/database/server";
import { createAdminClient } from "@/services/database/admin";
import { cancelSubscriptionNow } from "@/lib/billing/cancelSubscriptionNow";

export const runtime = "nodejs";

export async function DELETE() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Fatal on failure — see the note above. The user keeps their account and can
    // retry or cancel from Billing, which is strictly better than being deleted
    // and still billed.
    const canceled = await cancelSubscriptionNow(user.id);
    if (!canceled.ok) {
      return NextResponse.json(
        {
          error: "subscription_cancel_failed",
          message:
            "We couldn't end your subscription, so we stopped before deleting anything. Try again, or cancel from Billing first.",
        },
        { status: 502 }
      );
    }

    const admin = createAdminClient();
    const { error } = await admin.auth.admin.deleteUser(user.id);

    if (error) {
      console.error("Failed to delete account:", error);
      return NextResponse.json({ error: "Failed to delete account" }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Account deletion error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
