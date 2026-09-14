/**
 * POST /api/billing/ensure-provisioned — give an account the signup grant and
 * the trial clock it should already have had.
 *
 * ⚠️ /auth/callback only provisions when `exchangeCodeForSession` succeeds, and
 * that fails on ordinary signups: a confirmation link opened in another browser
 * (no PKCE code_verifier cookie) or pre-opened by a mail scanner. Supabase has
 * already confirmed the email, so the person signs in with a password, never
 * touches the callback, and would sit at zero credits. Provisioning therefore
 * runs from the first authenticated page, which every entry path reaches.
 *
 * ⚠️ The already-provisioned path must stay one primary-key lookup. Every
 * signed-in user hits this once per tab.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createAdminClient } from "@/services/database/admin";
import { grantSignupCredits } from "@/lib/billing/credits";

export const runtime = "nodejs";

export async function POST() {
  const { user, error: authError } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const admin = createAdminClient();
    const { data: existing } = await admin
      .from("user_credits")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (existing) return NextResponse.json({ granted: false });

    // Missing row: this account never went through a successful callback.
    // grantSignupCredits writes the trial_grants row too, and is idempotent —
    // it never overwrites an existing trial start, so someone who is returning
    // resumes the remainder of their original window rather than getting a
    // fresh seven days.
    const granted = await grantSignupCredits(user.id, user.email);
    if (granted) {
      console.warn(
        `[billing/ensure-provisioned] repaired unprovisioned account ${user.id} — signup callback never completed`,
      );
    }
    return NextResponse.json({ granted: Boolean(granted) });
  } catch (err) {
    // Never surfaces as a failure. This runs on page load for everybody, and the
    // row is untouched on a throw, so the next load tries again.
    console.error("[billing/ensure-provisioned] failed:", err?.message);
    return NextResponse.json({ granted: false });
  }
}
