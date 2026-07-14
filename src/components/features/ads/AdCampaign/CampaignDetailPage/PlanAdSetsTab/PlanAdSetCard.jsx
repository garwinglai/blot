"use client";

import { useState } from "react";
import { TrashIcon } from "@heroicons/react/24/outline";

/**
 * One editable ad set in the plan wizard. The headline control is the
 * destination toggle — Meta puts conversion location on the ad set, so this is
 * where "Instant Form vs website" lives, and two cards in one campaign can
 * differ. Website ad sets take a landing URL; form ad sets use the campaign form
 * for now (per-ad-set forms are the next slice). Audience/budget still show
 * read-only here — their editors are the follow-up.
 */
export default function PlanAdSetCard({ index, adSet, destination, canRemove, onSetDestination, onSetLandingUrl, onRemove }) {
  const name = adSet?.name || adSet?.role || `Ad set ${index + 1}`;
  const isForm = destination === "INSTANT_FORM";
  const [url, setUrl] = useState(adSet?.landing_url || "");

  return (
    <div className="rounded-lg border border-slate/20 bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] font-medium text-ink truncate">{name}</span>
        {canRemove && (
          <button onClick={onRemove} aria-label="Remove ad set" className="p-1 text-slate/50 hover:text-red-500 transition-colors">
            <TrashIcon className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="mt-3">
        <span className="block text-[11px] text-slate/60 mb-1.5">Where leads land</span>
        <div className="inline-flex rounded-md border border-slate/25 p-0.5 gap-0.5">
          <Toggle active={isForm} onClick={() => onSetDestination("INSTANT_FORM")}>Instant Form</Toggle>
          <Toggle active={!isForm} onClick={() => onSetDestination("WEBSITE", url || null)}>Website</Toggle>
        </div>
      </div>

      {isForm ? (
        <p className="text-[11px] text-slate/60 mt-2 leading-snug">
          Leads fill a form inside the ad — no landing page. Uses the campaign form for now.
        </p>
      ) : (
        <div className="mt-2">
          <label className="block text-[11px] text-slate/60 mb-1">Landing URL</label>
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onBlur={() => onSetLandingUrl(url)}
            placeholder="https://yoursite.com/offer"
            className="w-full text-[12px] px-3 py-2 rounded-md border border-slate/25 bg-paper text-ink focus:outline-none focus:ring-2 focus:ring-plum/30"
          />
          <p className="text-[11px] text-slate/60 mt-1">Needs your Meta pixel to track leads.</p>
        </div>
      )}

      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[12px]">
        <Row label="Audience" value={audienceSummary(adSet)} />
        <Row label="Budget" value={budgetSummary(adSet)} />
      </dl>
    </div>
  );
}

function Toggle({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-[12px] px-2.5 py-1 rounded transition-colors ${
        active ? "bg-plum text-cream" : "text-slate hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

function Row({ label, value }) {
  return (
    <div>
      <dt className="text-slate/60">{label}</dt>
      <dd className="text-ink mt-0.5">{value}</dd>
    </div>
  );
}

function audienceSummary(adSet) {
  const t = adSet?.targeting || {};
  if (t.custom_locations?.length) return "Near your location";
  if (t.regions?.length) return `${t.regions.length} region${t.regions.length === 1 ? "" : "s"}`;
  const countries = t.countries?.length ? t.countries : ["US"];
  return countries.join(", ");
}

function budgetSummary(adSet) {
  if (typeof adSet?.budget_cents === "number" && adSet.budget_cents > 0) {
    return `$${(adSet.budget_cents / 100).toFixed(2)}/day`;
  }
  if (typeof adSet?.budget_split_pct === "number") return `${adSet.budget_split_pct}% of budget`;
  return "Shared with campaign";
}
