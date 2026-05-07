/**
 * Mark Meta Custom Audience TOS as accepted.
 * POST /api/integrations/meta/accept-tos
 *
 * Persists `custom_audience_tos_accepted_at` on user_integrations.metadata
 * (the Meta integration row). Meta's TOS itself is accepted on Facebook
 * Business Manager — Blot can't accept on the user's behalf. This endpoint
 * just records that the user clicked "I've accepted" so we can skip the
 * pre-upload prompt next time. If Meta later returns subcode 1870090 on a
 * push, the flag is reverted by the upload route's error handler.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function POST() {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: integration, error: fetchErr } = await supabase
      .from("user_integrations")
      .select("id, metadata")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .eq("is_active", true)
      .not("ad_account_id", "is", null)
      .limit(1)
      .maybeSingle();

    if (fetchErr || !integration) {
      return NextResponse.json({ error: "Meta integration not found" }, { status: 404 });
    }

    const acceptedAt = new Date().toISOString();
    const nextMetadata = {
      ...(integration.metadata || {}),
      custom_audience_tos_accepted_at: acceptedAt,
    };

    const { error: updateErr } = await supabase
      .from("user_integrations")
      .update({ metadata: nextMetadata })
      .eq("id", integration.id);

    if (updateErr) {
      console.error("[accept-tos] update failed:", updateErr);
      return NextResponse.json({ error: "Failed to persist acceptance" }, { status: 500 });
    }

    return NextResponse.json({ success: true, accepted_at: acceptedAt });
  } catch (err) {
    console.error("[accept-tos] error:", err);
    return NextResponse.json({ error: err?.message || "Internal server error" }, { status: 500 });
  }
}
