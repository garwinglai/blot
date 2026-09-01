"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

/**
 * Where an OAuth popup lands. It tells the window that opened it what happened,
 * then gets out of the way.
 *
 * ⚠️ THIS LIVES OUTSIDE (platform) AND MUST STAY OUTSIDE. It used to sit at
 * /settings/oauth-callback, inside a layout that renders `children` for exactly
 * one path (/design-preview) and throws them away for everything else. So this
 * page never ran: the popup showed the home workspace under an /settings/
 * oauth-callback URL, none of the code below executed, and every popup-based
 * integration — Canva, Shopify, Meta, Instagram — silently failed to hand its
 * result back. People closed the popup by hand and reloaded to see the result.
 *
 * ⚠️ IT IS ALSO PUBLIC, ON PURPOSE. There is nothing private here: it reads four
 * query parameters and echoes them to an opener on the same origin. Putting it
 * behind auth means a popup whose session cookie is missing lands on a login
 * screen instead of reporting the connection that already succeeded server-side.
 *
 * ⚠️ THREE WAYS OUT, BECAUSE EACH ONE CAN FAIL ALONE. A provider that sends
 * Cross-Origin-Opener-Policy on its consent screen severs this window from its
 * opener for good, which kills postMessage AND makes our own window.close()
 * refuse. localStorage still crosses, because it is keyed on origin rather than
 * on a window relationship, and the settings page polls it. If all of that
 * misses, the opener refetches when it sees this window close, and if THAT
 * misses the visitor is told they can close it themselves.
 */
export default function OAuthCallbackPage() {
  return (
    <Suspense fallback={<CallbackUI />}>
      <OAuthCallbackContent />
    </Suspense>
  );
}

function CallbackUI({ showClose }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-paper px-6">
      <div className="text-center">
        {showClose ? (
          <>
            <p className="text-ink font-medium mb-2">Connection complete</p>
            <p className="text-slate text-sm">You can close this window.</p>
          </>
        ) : (
          <>
            <div className="w-8 h-8 border-2 border-plum border-t-transparent rounded-full animate-spin mx-auto mb-4" />
            <p className="text-slate">Completing connection...</p>
          </>
        )}
      </div>
    </div>
  );
}

function OAuthCallbackContent() {
  const searchParams = useSearchParams();
  const [showClose, setShowClose] = useState(false);

  useEffect(() => {
    const error = searchParams.get("error");
    const status = searchParams.get("status");

    const result = {
      type: "oauth_callback",
      integration: searchParams.get("integration"),
      status,
      error,
      message: searchParams.get("message"),
      success: !error && status !== "error",
    };

    // First, because it is the only channel a severed opener cannot break.
    try {
      localStorage.setItem("oauth_callback_result", JSON.stringify({ ...result, timestamp: Date.now() }));
    } catch { /* private window, or storage disabled — the other two still run */ }

    if (window.opener) {
      try {
        window.opener.postMessage(result, window.location.origin);
      } catch { /* severed by the provider's COOP header */ }
    }

    const timer = setTimeout(() => {
      try { window.close(); } catch { /* not ours to close any more */ }
      // Still here means close() was refused. Say so rather than sitting on a
      // spinner that never resolves.
      setTimeout(() => setShowClose(true), 500);
    }, 300);

    return () => clearTimeout(timer);
  }, [searchParams]);

  return <CallbackUI showClose={showClose} />;
}
