/**
 * POST /api/billing/ensure-provisioned — give an account the signup grant and
 * the trial clock it should already have had.
 *
 * ⚠️ THIS EXISTS BECAUSE PROVISIONING WAS ATTACHED TO A ROUTE INSTEAD OF TO THE
 * ACCOUNT. grantSignupCredits had exactly one caller, /auth/callback, and that
 * callback only runs its body when `exchangeCodeForSession` SUCCEEDS. There are
 * two ordinary ways for the exchange to fail on a real signup:
 *
 *   1. The confirmation link is opened in a different browser or device from the
 *      one that signed up, so the PKCE code_verifier cookie is not on the
 *      request. Supabase has already stamped `email_confirmed_at` by then — the
 *      verify step happens before the redirect — so the account is confirmed and
 *      unprovisioned, which is the worst of both.
 *   2. A mail scanner opens the link first and burns the one-time code.
 *
 * Either way the person then signs in with their password, which calls
 * `signInWithPassword` in the browser and goes straight to /home. It never
 * touches /auth/callback, so nothing ever grants them credits. They land on a
 * working, confirmed, signed-in account with a balance of zero and a trial
 * countdown that reads a healthy seven days, because trialEndsAt falls back to
 * auth.users.created_at when there is no trial_grants row. That combination —
 * "I can see the free trial but I have no credits" — is what a real customer
 * reported on 2026-09-03, and the data confirmed it: every account that got
 * credits signed in within one second of confirming, and the one that did not
 * had a 229-second gap.
 *
 * ⚠️ THE FIX IS NOT TO MAKE THE CALLBACK MORE RELIABLE. It cannot be — case 1
 * has no session on that request at all, so there is nothing to provision. The
 * fix is that provisioning belongs on the first authenticated PAGE, which every
 * entry path reaches. Same reasoning, and the same shape, as ClaimLead.
 *
 * ⚠️ THE ALREADY-PROVISIONED CASE MUST STAY CHEAP. Every signed-in user hits
 * this once per tab and almost all of them are fine, so the happy path is ONE
 * indexed primary-key lookup and a return. grantSignupCredits is only called
 * when the row is genuinely absent.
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

    // The overwhelming majority of calls stop here, one query in.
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
    /**
     * ⚠️ NEVER SURFACES AS A FAILURE. This runs on page load for everybody; a
     * blip here must not become a visible error on an account that is fine. The
     * row is untouched on a throw, so the next load tries again.
     */
    console.error("[billing/ensure-provisioned] failed:", err?.message);
    return NextResponse.json({ granted: false });
  }
}
