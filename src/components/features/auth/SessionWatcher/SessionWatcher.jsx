"use client";

import { useEffect } from "react";
import { createClient } from "@/services/database/client";
import { isDeliberateSignOut } from "@/lib/auth/signOut";
import { signInPath } from "@/lib/utils/signInPath";
import { useApiSessionGuard } from "./useApiSessionGuard";

/**
 * Watches the session for the whole time the platform is open.
 *
 * Middleware only checks auth on navigation, and the platform is a long-lived
 * client app — someone can sit on /home for hours. If the session dies in that
 * window (refresh token revoked, password changed, signed out in another tab)
 * nothing on screen changes and every request quietly starts failing. This
 * listens for the moment Supabase gives up on the session and sends the user to
 * sign in, holding onto the page they were on so they come back to it.
 *
 * That event only fires when the client itself gives up, which can lag the real
 * death of a session by up to a token lifetime. useApiSessionGuard covers that
 * gap by reading the verdict off our own API responses instead.
 */
export default function SessionWatcher() {
  useApiSessionGuard();

  useEffect(() => {
    const supabase = createClient();

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // Supabase emits SIGNED_OUT both for an explicit sign-out and for a
      // refresh it can no longer complete. A session on the event means it is
      // neither, so there is nothing to react to.
      if (event !== "SIGNED_OUT" || session) return;
      if (isDeliberateSignOut()) return;

      const target = window.location.pathname + window.location.search;
      window.location.href = signInPath(target, "session_expired");
    });

    return () => data.subscription.unsubscribe();
  }, []);

  return null;
}
