"use client";

import { useEffect, useState } from "react";
import { FLAG_COOKIE, decodeCookie } from "@/lib/admin/impersonation";

/**
 * Shown only to an admin who is inside someone else's account, and only in
 * their own browser — it is driven by a cookie the visit sets, so the account's
 * real owner never sees it.
 *
 * Top centre, between the sidebar logo and the onboarding checklist that floats
 * top right. Fixed rather than part of the flow, so the layout every other user
 * sees is not reflowed by a bar only an admin ever gets.
 */
export default function AdminViewBar() {
  const [email, setEmail] = useState(null);

  // Read after mount rather than on the server: the layout is shared by every
  // account, and a banner that renders from SSR would have to be threaded
  // through it for everyone to benefit nobody.
  useEffect(() => {
    const prefix = `${FLAG_COOKIE}=`;
    const raw = document.cookie.split("; ").find((c) => c.startsWith(prefix));
    setEmail(decodeCookie(raw?.slice(prefix.length))?.email || null);
  }, []);

  if (!email) return null;

  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 rounded-full bg-coal px-4 py-2 text-sm text-cream shadow-lg">
      <span className="h-1.5 w-1.5 rounded-full bg-apricot shrink-0" />
      <span className="truncate">
        Viewing <span className="font-medium">{email}</span> · read-only
      </span>
      <a
        href="/api/admin/impersonate/stop"
        className="shrink-0 rounded-full bg-cream/15 px-3 py-1 hover:bg-cream/25 transition-colors"
      >
        Exit
      </a>
    </div>
  );
}
