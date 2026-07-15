"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import PlanFieldModal from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/PlanFieldModal";

/**
 * Per-ad-set detailed targeting (interests). Typeahead-search Meta's interest
 * taxonomy and add the ones that fit; each becomes a removable chip. Stored as
 * [{ id, name }] — push sends these. Narrows who sees the ad set. With Advantage+
 * Audience on, Meta treats them as a starting point and expands beyond them.
 */
export default function AdSetDetailedTargetingEditor({ isOpen, adSet, onClose, onSave }) {
  const initial = useMemo(
    () => (Array.isArray(adSet?.targeting?.interests) ? adSet.targeting.interests.filter((i) => i?.id && i?.name) : []),
    [adSet?.targeting?.interests],
  );
  const [selected, setSelected] = useState(initial);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    if (!isOpen) return;
    setSelected(initial);
    setQuery("");
    setResults([]);
    setErr(null);
  }, [isOpen, initial]);

  // Debounced interest search. A monotonic request id guards against out-of-order
  // responses overwriting a newer query's results.
  useEffect(() => {
    const q = query.trim();
    if (!q) { setResults([]); setLoading(false); return; }
    setLoading(true);
    const myId = ++reqIdRef.current;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/meta/interest-search?q=${encodeURIComponent(q)}`);
        const data = await res.json().catch(() => ({}));
        if (myId !== reqIdRef.current) return;
        if (!res.ok) throw new Error(data?.error || "Search failed");
        setResults(Array.isArray(data.interests) ? data.interests : []);
        setErr(null);
      } catch (e) {
        if (myId !== reqIdRef.current) return;
        setErr(e?.message || "Search failed");
        setResults([]);
      } finally {
        if (myId === reqIdRef.current) setLoading(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  const selectedIds = new Set(selected.map((i) => i.id));
  const add = (r) => { setSelected((cur) => [...cur, { id: r.id, name: r.name }]); setQuery(""); setResults([]); };
  const remove = (id) => setSelected((cur) => cur.filter((i) => i.id !== id));

  const changed = JSON.stringify(selected.map((i) => i.id).sort()) !== JSON.stringify(initial.map((i) => i.id).sort());
  const options = results.filter((r) => !selectedIds.has(r.id));

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Detailed targeting"
      description="Narrow this ad set to people with specific interests. Leave empty to let Meta find the audience from your creative and other signals."
      onSave={() => onSave(selected)}
      canSave={changed}
    >
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((i) => (
            <span key={i.id} className="inline-flex items-center gap-1 text-[12px] bg-plum/10 text-plum rounded-full pl-2.5 pr-1 py-1">
              {i.name}
              <button type="button" onClick={() => remove(i.id)} aria-label={`Remove ${i.name}`} className="p-0.5 hover:text-plum/70">
                <XMarkIcon className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search interests, e.g. yoga, running, small business"
          autoFocus
          className="w-full text-[13px] px-3 py-2 rounded-md border border-slate/25 bg-paper text-ink focus:outline-none focus:ring-2 focus:ring-plum/30"
        />
        {loading && <p className="text-[12px] text-slate mt-2">Searching…</p>}
        {err && <p className="text-[12px] text-apricot mt-2">{err}</p>}
        {!loading && !err && query.trim() && options.length === 0 && (
          <p className="text-[12px] text-slate mt-2">No interests found. Try a different term.</p>
        )}
        {options.length > 0 && (
          <div className="mt-2 max-h-56 overflow-y-auto rounded-md border border-slate/15 divide-y divide-slate/10">
            {options.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => add(r)}
                className="w-full text-left px-3 py-2 hover:bg-plum/5 transition-colors"
              >
                <span className="text-[13px] text-ink">{r.name}</span>
                <span className="block text-[11px] text-slate/60">
                  {[r.path, r.reach].filter(Boolean).join(" · ")}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </PlanFieldModal>
  );
}
