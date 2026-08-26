"use client";

import { useState } from "react";
import { SearchInput } from "@/components/ui";
import UserRow from "./UserRow";
import UserDetailModal from "./UserDetailModal";
import FilterChips from "./FilterChips";
import { filterUsers } from "./userFilters";

// Written out rather than built from a token, because Tailwind only ships
// classes it can see as complete strings in the source.
const COLUMNS = [
  { label: "Who", className: "text-left" },
  { label: "Name", className: "text-left" },
  { label: "Onboarding", className: "text-left" },
  { label: "Plan", className: "text-left" },
  { label: "Credits left", className: "text-right" },
  { label: "Spent", className: "text-right" },
  { label: "Chats", className: "text-right" },
  { label: "Campaigns", className: "text-right" },
  { label: "Signed up", className: "text-left" },
  { label: "Last active", className: "text-left" },
];

/**
 * Every account, and how far each one got.
 *
 * Sorted newest first because the question this answers most often is about a
 * signup that just happened. Clicking a row opens everything we hold on them.
 */
export default function UsersDashboard({ users }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState(null);

  const visible = filterUsers(users, { query, filter });

  return (
    <div className="max-w-6xl">
      <h1 className="text-2xl text-ink mb-1">Users</h1>
      <p className="text-sm text-slate mb-6">
        Every account, where it stopped in onboarding, and what it has spent.
        Click a row for the full record.
      </p>

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Search by email or business"
          className="max-w-sm flex-1 min-w-[14rem]"
        />
        <FilterChips users={users} filter={filter} onChange={setFilter} />
      </div>

      {visible.length === 0 ? (
        <div className="rounded-xl border border-slate/20 px-4 py-8 text-center text-sm text-slate">
          {users.length === 0 ? "No accounts yet." : "Nobody matches that."}
        </div>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-xs text-slate border-b border-slate/20">
            <tr>
              {COLUMNS.map((c) => (
                <th key={c.label} className={`${c.className} px-3 py-2 font-normal`}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((u) => (
              <UserRow key={u.userId} user={u} onOpen={() => setSelected(u)} />
            ))}
          </tbody>
        </table>
      )}

      {selected && <UserDetailModal user={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
