"use client";

import { useEffect } from "react";
import { createClient } from "@/services/database/client";
import { signInPath } from "@/lib/utils/signInPath";
import { isDeliberateSignOut } from "@/lib/auth/signOut";
import { createSessionAwareFetch, makeIsOwnApiCall } from "./sessionAwareFetch";

/**
 * Notices that the SERVER thinks the session is dead — which the auth state
 * listener cannot see.
 *
 * The session lives in cookies (createBrowserClient), not localStorage, so
 * supabase-js has no cross-tab storage event to sync on. Sign out in one tab and
 * a second tab holding the platform open keeps its cookies, keeps its unexpired
 * JWT, and looks perfectly signed in — while every API route it calls gets 403
 * session_not_found from GoTrue and answers 401 "Unauthorized". The user sees
 * that word printed on whatever button they pressed, with no way back, and it
 * can take up to a token lifetime for the refresh to fail and fire the
 * SIGNED_OUT event SessionWatcher listens for.
 *
 * So: watch our own API responses. A 401 from a same-origin /api/ route is the
 * first hard evidence the session is gone, and it lands the moment the user
 * tries to do something.
 */
export function useApiSessionGuard() {
  useEffect(() => {
    const originalFetch = window.fetch;

    const patched = createSessionAwareFetch({
      originalFetch,
      isOwnApiCall: makeIsOwnApiCall(window.location.origin),
      getUser: async () => (await createClient().auth.getUser()).data?.user || null,
      isDeliberate: isDeliberateSignOut,
      onExpired: () => {
        const target = window.location.pathname + window.location.search;
        window.location.href = signInPath(target, "session_expired");
      },
    });

    window.fetch = patched;
    return () => {
      // Only take back what we put there. Something mounted later may own
      // window.fetch by now, and restoring over it would undo their work.
      if (window.fetch === patched) window.fetch = originalFetch;
    };
  }, []);
}
