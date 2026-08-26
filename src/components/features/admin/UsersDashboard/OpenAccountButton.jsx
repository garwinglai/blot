"use client";

import { useState } from "react";
import { Button, ErrorMessage } from "@/components/ui";
import { isAdminEmail } from "@/lib/admin/isAdminEmail";

/**
 * Signs the admin's browser into this account so they can watch how the user
 * actually runs their ads, instead of inferring it from table rows.
 *
 * The visit is read-only and the user is never notified, which is the whole
 * point: research that changes what it is watching isn't research.
 */
export default function OpenAccountButton({ user }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  // An admin account would just bounce back out of the user-facing app.
  if (isAdminEmail(user.email)) return null;

  const open = async () => {
    // Opened synchronously, before the first await: a window.open that lands
    // after one has lost the user gesture and the popup blocker eats it.
    const tab = window.open("about:blank", "_blank");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/impersonate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.userId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not open that account.");
      // A blocked popup would strand the swapped session with nothing showing
      // it, so fall back to this tab rather than leaving no window open.
      if (tab) tab.location.href = "/home";
      else window.location.href = "/home";
      setBusy(false);
    } catch (e) {
      tab?.close();
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-slate/20 px-3 py-3">
      <p className="text-xs text-slate leading-relaxed">
        Opens their account in a new tab, read-only, so nothing you click can change their
        account or spend their credits. Your whole browser signs in as them, so leave from
        the bar at the top before using admin again.
      </p>
      <div className="shrink-0 text-right">
        <Button size="sm" onClick={open} loading={busy} disabled={busy}>
          {busy ? "Opening" : "Open their account"}
        </Button>
        <ErrorMessage message={error} className="mt-1.5 max-w-[14rem]" />
      </div>
    </div>
  );
}
