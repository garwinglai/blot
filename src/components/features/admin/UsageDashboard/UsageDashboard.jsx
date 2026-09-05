"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SearchInput } from "@/components/ui";
import AdjustModal from "./AdjustModal";
import RecentGrants from "./RecentGrants";
import UserRow from "./UserRow";

/**
 * Adjust what an account gets: credits, and free trial days. Comping a prospect
 * enough to actually try Blot, taking a comp back when it went to the wrong
 * account, and giving someone who ran out of week a few more days.
 *
 * Credits act on the purchased pool, so a grant never expires and survives them
 * subscribing later. Plan credits are never touched from here — the renewal cron
 * SETS that pool, so any hand adjustment to it would be wiped at the next cycle.
 *
 * Free days are stored as `trial_grants.trial_extra_days`, NOT by moving the
 * trial start date. See the migration for why that distinction is load-bearing.
 */
export default function UsageDashboard({ users, recent }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [target, setTarget] = useState(null);

  const q = query.trim().toLowerCase();
  const visible = q
    ? users.filter(
        (u) =>
          u.email.toLowerCase().includes(q) ||
          (u.name || "").toLowerCase().includes(q) ||
          u.userId.includes(q)
      )
    : users;

  return (
    <div className="max-w-5xl">
      <h1 className="text-2xl text-ink mb-1">Usage</h1>
      <p className="text-sm text-slate mb-6">
        Adjust an account by hand. Credits act on purchased credits, which never
        expire and stay put if the user subscribes or cancels. Free days extend the
        trial without changing when it started.
      </p>

      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder="Search by email or business"
        className="mb-4 max-w-sm"
      />

      {visible.length === 0 ? (
        <div className="rounded-xl border border-slate/20 px-4 py-8 text-center text-sm text-slate">
          {users.length === 0 ? "No accounts yet." : `Nobody matches "${query}".`}
        </div>
      ) : (
        <table className="w-full text-sm mb-10">
          <thead className="text-xs text-slate border-b border-slate/20">
            <tr>
              <th className="text-left px-3 py-2 font-normal">Who</th>
              <th className="text-left px-3 py-2 font-normal">Plan</th>
              <th className="text-left px-3 py-2 font-normal">Trial</th>
              <th className="text-right px-3 py-2 font-normal">Purchased</th>
              <th className="text-right px-3 py-2 font-normal">Plan credits</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {visible.map((u) => (
              <UserRow key={u.userId} user={u} onAdjust={() => setTarget(u)} />
            ))}
          </tbody>
        </table>
      )}

      <RecentGrants grants={recent} />

      {target && (
        <AdjustModal
          user={target}
          onClose={() => setTarget(null)}
          onDone={() => {
            setTarget(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
