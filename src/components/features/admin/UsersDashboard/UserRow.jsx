"use client";

import { relativeTime } from "@/lib/utils/dateFormat";
import PhasePill from "./PhasePill";
import CopyButton from "./CopyButton";

const PLAN_LABELS = { free: "Free", light: "Light", pro: "Pro" };

export default function UserRow({ user, onOpen }) {
  return (
    <tr
      onClick={onOpen}
      className="border-b border-slate/10 cursor-pointer hover:bg-coal/[0.03] transition-colors"
    >
      <td className="px-3 py-3">
        <div className="flex items-center gap-1.5">
          <span className="text-ink truncate">{user.email}</span>
          <CopyButton value={user.email} label="Copy email" />
        </div>
        {user.business && <div className="text-xs text-slate truncate">{user.business}</div>}
      </td>
      <td className="px-3 py-3 text-ink">
        {user.name || <span className="text-slate/40">—</span>}
      </td>
      <td className="px-3 py-3">
        <PhasePill onboarding={user.onboarding} />
      </td>
      <td className="px-3 py-3 text-slate whitespace-nowrap">
        {PLAN_LABELS[user.plan] || user.plan}
      </td>
      {/* Credits left, then what they've burned. Balance alone can't tell a
          user who never started from one who used everything. */}
      <td className="px-3 py-3 text-right text-ink tabular-nums">
        {(user.purchased + user.planCredits).toLocaleString()}
      </td>
      <td className="px-3 py-3 text-right text-slate tabular-nums">
        {user.creditsSpent.toLocaleString()}
      </td>
      <td className="px-3 py-3 text-right text-slate tabular-nums">
        {user.counts.conversations}
      </td>
      <td className="px-3 py-3 text-right text-slate tabular-nums">{user.counts.campaigns}</td>
      <td className="px-3 py-3 text-slate whitespace-nowrap text-xs">
        {relativeTime(user.createdAt)}
      </td>
      {/* Their newest chat, not their newest sign-in — an admin opening this
          account signs in as them and would otherwise show up here. */}
      <td className="px-3 py-3 whitespace-nowrap text-xs">
        {user.lastActiveAt ? (
          <span className="text-slate">{relativeTime(user.lastActiveAt)}</span>
        ) : (
          <span className="text-slate/40">—</span>
        )}
      </td>
    </tr>
  );
}
