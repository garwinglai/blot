"use client";

import { useState } from "react";
import { SearchInput } from "@/components/ui";
import FunnelBar from "./FunnelBar";
import PersonRow from "./PersonRow";

const COLUMNS = ["Email", "Website", "Stopped at", "Account", "Started", "Last seen"];

/**
 * ⚠️ "TO CHASE" IS THE DEFAULT VIEW, AND THAT IS THE WHOLE REASON THIS PAGE
 * EXISTS. The full list is mostly people who left without typing anything, who
 * cannot be contacted and cannot be helped. The ones worth opening a tab for are
 * the people who handed over an email and then stopped — so that is what loads.
 */
const FILTERS = [
  {
    key: "chase",
    label: "To chase",
    // ⚠️ `accountDeleted` IS EXCLUDED OR THIS LIST IS A LIE. Those people
    // already signed up; their account was removed afterwards. Emailing them
    // about the onboarding they abandoned would be about a thing that happened.
    of: (p) => !p.isAnonymous && !p.accountDeleted && !p.account?.done,
  },
  { key: "anonymous", label: "Left without typing", of: (p) => p.isAnonymous },
  { key: "accounts", label: "Made an account", of: (p) => Boolean(p.account) },
  { key: "deleted", label: "Account deleted", of: (p) => p.accountDeleted },
  { key: "all", label: "Everyone", of: () => true },
];

export default function OnboardingFunnel({ funnel, people }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("chase");

  const match = FILTERS.find((f) => f.key === filter) || FILTERS[3];
  const needle = query.trim().toLowerCase();
  const visible = people.filter(
    (p) =>
      match.of(p) &&
      (!needle ||
        p.email?.toLowerCase().includes(needle) ||
        p.websiteUrl?.toLowerCase().includes(needle))
  );

  return (
    <div className="max-w-6xl">
      <h1 className="text-2xl text-ink mb-1">Onboarding</h1>
      <p className="text-sm text-slate mb-6">
        Everyone who opened /start, and where they stopped. People who gave an
        email but never finished are the ones you can still go and get.
      </p>

      <FunnelBar funnel={funnel} />

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Search by email or website"
          className="max-w-sm flex-1 min-w-[14rem]"
        />
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => {
            const count = people.filter(f.of).length;
            return (
              <button
                key={f.key}
                type="button"
                onClick={() => setFilter(f.key)}
                className={`rounded-full px-3 py-1 text-xs transition-colors ${
                  filter === f.key
                    ? "bg-plum text-on-plum"
                    : "bg-coal/5 text-slate hover:text-ink"
                }`}
              >
                {f.label}
                <span className="ml-1.5 tabular-nums opacity-70">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-xl border border-slate/20 px-4 py-8 text-center text-sm text-slate">
          {people.length === 0 ? "Nobody has opened /start yet." : "Nobody matches that."}
        </div>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-xs text-slate border-b border-slate/20">
            <tr>
              {COLUMNS.map((c) => (
                <th key={c} className="text-left px-3 py-2 font-normal">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((p) => (
              <PersonRow key={p.id} person={p} />
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
