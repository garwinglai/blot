"use client";

import { Button } from "@/components/ui";

const PLAN_LABELS = { free: "Free", light: "Light", pro: "Pro" };

export default function UserRow({ user, onGrant }) {
  return (
    <tr className="border-b border-slate/10">
      <td className="px-3 py-3">
        <div className="text-ink">{user.email}</div>
        {user.name && <div className="text-xs text-slate">{user.name}</div>}
      </td>
      <td className="px-3 py-3 text-slate">
        {PLAN_LABELS[user.plan] || user.plan}
        {user.plan !== "free" && user.subscriptionStatus !== "active" && (
          <span className="text-xs text-slate/70"> ({user.subscriptionStatus})</span>
        )}
      </td>
      <td className="px-3 py-3 text-right text-ink tabular-nums">
        {user.purchased.toLocaleString()}
        {/* The one case where a grant lands but can't be spent. Say so on the row
            rather than letting it look like the credits never arrived. */}
        {user.heldBack && (
          <div className="text-xs text-apricot">Held back, auto-spend off</div>
        )}
      </td>
      <td className="px-3 py-3 text-right text-slate tabular-nums">
        {user.planCredits.toLocaleString()}
      </td>
      <td className="px-3 py-3 text-right">
        {/* "Adjust", not "Add": this opens both directions. A button that says
            Add is why removing credits was invisible for as long as it was. */}
        <Button variant="outline-plum" size="sm" onClick={onGrant}>
          Adjust
        </Button>
      </td>
    </tr>
  );
}
