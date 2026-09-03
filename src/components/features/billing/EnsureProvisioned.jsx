"use client";

import { useEffect, useRef } from "react";
import { mutate } from "swr";

/**
 * Makes sure the signed-in account actually has its signup grant and trial clock.
 *
 * ⚠️ IT RUNS HERE RATHER THAN IN /auth/callback FOR THE SAME REASON ClaimLead
 * DOES, and it is the same bug twice. The callback body only runs when the PKCE
 * code exchange succeeds, and an email confirmation link opened in a different
 * browser than the one that signed up has no code_verifier cookie, so it fails.
 * Supabase has already confirmed the email at that point, so the person just
 * signs in with their password instead — which never touches the callback. They
 * end up on a confirmed, working account with zero credits and a trial pill that
 * cheerfully reads "7 days left", because the trial start falls back to
 * auth.users.created_at while the credit balance has no row to fall back to.
 *
 * This sits on the first authenticated PAGE, which every entry path reaches, so
 * no auth route has to remember.
 *
 * ⚠️ THE HEALTHY CASE IS ONE INDEXED LOOKUP. The route checks for the
 * user_credits row and returns; it only provisions when the row is missing. That
 * matters because every signed-in user mounts this and almost none of them need
 * it.
 *
 * ⚠️ ONCE PER TAB, VIA sessionStorage, and the grant itself is idempotent in
 * Postgres anyway (unique on user_id, with the 23505 race handled). This only
 * stops it firing on every client-side navigation.
 */

const ONCE_KEY = "blot:provisionChecked";

export default function EnsureProvisioned() {
  const firedRef = useRef(false);

  useEffect(() => {
    if (firedRef.current) return;
    firedRef.current = true;

    try {
      if (sessionStorage.getItem(ONCE_KEY) === "1") return;
      sessionStorage.setItem(ONCE_KEY, "1");
    } catch {
      // Private mode or blocked storage. Falling through costs one extra
      // request on a navigation, which the idempotent route absorbs.
    }

    fetch("/api/billing/ensure-provisioned", { method: "POST" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data?.granted) return;
        // Credits and the trial were fetched before either existed. Without
        // this the balance reads zero and the composer stays gated until
        // something else happens to revalidate.
        mutate("/api/billing/trial");
      })
      .catch(() => {
        // Nothing to tell the user. Nothing was written on a failure, so the
        // next page load tries again.
      });
  }, []);

  return null;
}
