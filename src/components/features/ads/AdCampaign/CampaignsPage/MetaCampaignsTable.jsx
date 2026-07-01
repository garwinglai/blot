"use client";

import { useState, useMemo, useRef, useEffect, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import { ArrowsUpDownIcon, ChevronDownIcon, ChevronUpIcon } from "@heroicons/react/24/outline";
import StatusDot from "./StatusDot";
import CampaignBadges from "./CampaignBadges";

const RETENTION_MS = 37 * 30 * 24 * 60 * 60 * 1000;

function formatCurrency(cents) {
  if (cents == null) return "—";
  return `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

function formatDateRange(startTime, endTime) {
  if (!startTime) return "—";
  const start = new Date(startTime);
  const end = endTime ? new Date(endTime) : null;
  const fmt = (d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  if (!end) return `${fmt(start)} – ongoing`;
  return `${fmt(start)} – ${fmt(end)}`;
}

function isAgedOut(c) {
  const ref = c.endTime || c.createdTime;
  if (!ref) return false;
  return Date.now() - new Date(ref).getTime() > RETENTION_MS;
}

const STATUS_RANK = { live: 0, idle: 1, in_meta_drafts: 2, paused: 3, archived: 4, deleted: 5 };
function statusKey(c) {
  if (c.status === "Active") return c.isSpending ? "live" : "idle";
  // Meta reports PAUSED for both never-live drafts and paused campaigns; the
  // merged went_live_at (from the DB row) tells them apart.
  if (c.status === "Paused") return c.wentLiveAt ? "paused" : "in_meta_drafts";
  if (c.status === "Deleted") return "deleted";
  return "archived";
}

const MOCK_ACTIONS = {
  // every 3rd campaign gets a mock issue + action mix so the column is visible
  issue: [
    { type: "creative_disapproved", label: "Creative disapproved" },
    { type: "low_ctr", label: "CTR below benchmark" },
    { type: "frequency_high", label: "Audience fatigue" },
  ],
  action: [
    { type: "approve_refresh", label: "Approve creative refresh" },
    { type: "review_budget", label: "Review budget shift" },
    { type: "approve_audience", label: "Approve new audience" },
  ],
};

function mockAttention(campaign, index) {
  if (campaign.hasIssues || campaign.actionsCount) {
    return {
      issuesCount: campaign.hasIssues ? campaign.issuesInfo?.length || 1 : 0,
      actionsCount: campaign.actionsCount || 0,
    };
  }
  // Deterministic mock so the same campaign always shows the same attention.
  const mod = index % 5;
  if (mod === 0) return { issuesCount: 1, actionsCount: 1 };
  if (mod === 1) return { issuesCount: 0, actionsCount: 2 };
  if (mod === 2) return { issuesCount: 2, actionsCount: 0 };
  return { issuesCount: 0, actionsCount: 0 };
}

function attentionScore(c, mock) {
  const spendNeeds = c.status === "Active" && !c.spendStatusUnknown && !c.isSpending ? 1 : 0;
  const unknown = c.spendStatusUnknown ? 0.5 : 0;
  return (mock.issuesCount || 0) * 2 + (mock.actionsCount || 0) + spendNeeds + unknown;
}

export default function MetaCampaignsTable({ campaigns, onSelect }) {
  const [sortKey, setSortKey] = useState("status");
  const [sortReversed, setSortReversed] = useState(false);

  const enriched = useMemo(
    () => campaigns.map((c, i) => ({ ...c, _attn: mockAttention(c, i) })),
    [campaigns],
  );

  const SORTERS = {
    recent: (a, b) => new Date(b.startTime || b.createdTime || 0) - new Date(a.startTime || a.createdTime || 0),
    spend: (a, b) => (b.insights?.spend || 0) - (a.insights?.spend || 0),
    budget: (a, b) => (b.dailyBudget || 0) - (a.dailyBudget || 0),
    status: (a, b) => (STATUS_RANK[statusKey(a)] ?? 9) - (STATUS_RANK[statusKey(b)] ?? 9),
    attention: (a, b) => attentionScore(b, b._attn) - attentionScore(a, a._attn),
    name: (a, b) => (a.name || "").localeCompare(b.name || "", undefined, { sensitivity: "base" }),
  };

  const handleSort = (key) => {
    if (sortKey === key) {
      setSortReversed((prev) => !prev);
    } else {
      setSortKey(key);
      setSortReversed(false);
    }
  };

  const sorted = useMemo(() => {
    const fn = SORTERS[sortKey] || SORTERS.recent;
    const arr = [...enriched].sort(fn);
    return sortReversed ? arr.reverse() : arr;
  }, [enriched, sortKey, sortReversed]);

  return (
    <div className="border border-slate/10 rounded-xl overflow-hidden bg-paper">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate/10 text-left text-[11px] uppercase tracking-wide text-slate/70">
            <th className="px-4 py-2 whitespace-nowrap"><SortHeader label="Status" active={sortKey === "status"} reversed={sortReversed} onClick={() => handleSort("status")} /></th>
            <th className="px-4 py-2" style={{ width: "100%" }}><SortHeader label="Campaign" active={sortKey === "name"} reversed={sortReversed} onClick={() => handleSort("name")} /></th>
            <th className="px-4 py-2 text-right whitespace-nowrap"><SortHeader label="Daily budget" active={sortKey === "budget"} reversed={sortReversed} onClick={() => handleSort("budget")} /></th>
            <th className="px-4 py-2 text-right whitespace-nowrap"><SortHeader label="Spent" active={sortKey === "spend"} reversed={sortReversed} onClick={() => handleSort("spend")} /></th>
            <th className="px-4 py-2 whitespace-nowrap"><SortHeader label="Dates" active={sortKey === "recent"} reversed={sortReversed} onClick={() => handleSort("recent")} /></th>
            <th className="px-4 py-2 whitespace-nowrap"><SortHeader label="Attention" active={sortKey === "attention"} reversed={sortReversed} onClick={() => handleSort("attention")} /></th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((c) => {
            const aged = isAgedOut(c);
            const key = statusKey(c);
            const showSpendStatus = c.status === "Active" && !aged;
            return (
              <tr
                key={c.id}
                onClick={() => onSelect?.(c.id, c.name)}
                className={`border-b border-slate/10 last:border-b-0 cursor-pointer hover:bg-slate/5 transition-colors ${aged ? "opacity-60" : ""}`}
              >
                <td className="px-4 py-3 whitespace-nowrap"><StatusDot status={key} /></td>
                <td className="px-4 py-3" style={{ width: "100%", maxWidth: 0 }}>
                  <NameCell name={c.name} objective={c.objective} aged={aged} />
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-ink whitespace-nowrap">
                  {aged ? <span className="text-slate/60">—</span> : c.dailyBudget ? <>{formatCurrency(c.dailyBudget)}<span className="text-slate/60 text-xs">/day</span></> : <span className="text-slate/60">—</span>}
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-ink whitespace-nowrap">
                  {aged ? <span className="text-slate/60">—</span> : formatCurrency(c.insights?.spend)}
                </td>
                <td className="px-4 py-3 text-slate text-xs whitespace-nowrap">
                  {formatDateRange(c.startTime, c.endTime)}
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <CampaignBadges
                    showSpendStatus={showSpendStatus}
                    isSpending={c.isSpending}
                    spendStatusUnknown={c.spendStatusUnknown}
                    issuesCount={c._attn.issuesCount}
                    actionsCount={c._attn.actionsCount}
                  />
                  {!showSpendStatus && !c._attn.issuesCount && !c._attn.actionsCount && (
                    <span className="text-xs text-slate/40">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function NameCell({ name, objective, aged }) {
  const ref = useRef(null);
  const [overflowing, setOverflowing] = useState(false);
  const [hover, setHover] = useState(false);
  const [coords, setCoords] = useState({ x: 0, y: 0 });
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setOverflowing(el.scrollWidth > el.clientWidth);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [name]);

  const onEnter = () => {
    if (!overflowing || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setCoords({ x: r.left, y: r.bottom + 6 });
    setHover(true);
  };

  return (
    <>
      <div onMouseEnter={onEnter} onMouseLeave={() => setHover(false)}>
        <div ref={ref} className="text-ink truncate">{name}</div>
        {(objective || aged) && (
          <div className="text-[11px] text-slate/70 truncate">
            {objective}
            {objective && aged && <span className="mx-1.5 text-slate/40">•</span>}
            {aged && <span className="text-slate/60 italic">3yr+ data cleared</span>}
          </div>
        )}
      </div>
      {mounted && hover && overflowing &&
        createPortal(
          <div
            style={{ position: "fixed", left: coords.x, top: coords.y, zIndex: 60, maxWidth: "min(28rem, calc(100vw - 16px))" }}
            className="px-2.5 py-1.5 rounded-md text-xs bg-coal text-cream shadow-md break-words pointer-events-none"
            role="tooltip"
          >
            {name}
          </div>,
          document.body,
        )
      }
    </>
  );
}

function SortHeader({ label, active, reversed, onClick }) {
  const Icon = active ? (reversed ? ChevronUpIcon : ChevronDownIcon) : ArrowsUpDownIcon;
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      className={`inline-flex items-center gap-1 hover:text-ink transition-colors ${active ? "text-ink" : ""}`}
    >
      {label}
      <Icon className="w-3 h-3" />
    </button>
  );
}
