"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import PlanFieldModal from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/PlanFieldModal";

/**
 * Per-ad-set languages (Meta locales). Typeahead-search Meta's language list and
 * add the ones to restrict to; each becomes a removable chip. Stored as
 * [{ key, name }] — push sends the keys. Empty = all languages (the default),
 * which is right unless the audience speaks a specific one.
 */
export default function AdSetLanguagesEditor({ isOpen, adSet, onClose, onSave }) {
  const initial = useMemo(
    () => (Array.isArray(adSet?.targeting?.locales) ? adSet.targeting.locales.filter((l) => l?.key != null) : []),
    [adSet?.targeting?.locales],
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

  // Debounced language search, guarded against out-of-order responses.
  useEffect(() => {
    const q = query.trim();
    if (!q) { setResults([]); setLoading(false); return; }
    setLoading(true);
    const myId = ++reqIdRef.current;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/meta/locale-search?q=${encodeURIComponent(q)}`);
        const data = await res.json().catch(() => ({}));
        if (myId !== reqIdRef.current) return;
        if (!res.ok) throw new Error(data?.error || "Search failed");
        setResults(Array.isArray(data.locales) ? data.locales : []);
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

  const selectedKeys = new Set(selected.map((l) => l.key));
  const add = (r) => { setSelected((cur) => [...cur, { key: r.key, name: r.name }]); setQuery(""); setResults([]); };
  const remove = (key) => setSelected((cur) => cur.filter((l) => l.key !== key));

  const changed = JSON.stringify(selected.map((l) => l.key).sort()) !== JSON.stringify(initial.map((l) => l.key).sort());
  const options = results.filter((r) => !selectedKeys.has(r.key));

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Languages"
      description="Restrict this ad set to people who use specific languages. Leave empty to reach all languages, which is usually right."
      onSave={() => onSave(selected)}
      canSave={changed}
    >
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((l) => (
            <span key={l.key} className="inline-flex items-center gap-1 text-[12px] bg-plum/10 text-plum rounded-full pl-2.5 pr-1 py-1">
              {l.name}
              <button type="button" onClick={() => remove(l.key)} aria-label={`Remove ${l.name}`} className="p-0.5 hover:text-plum/70">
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
          placeholder="Search languages, e.g. English, Spanish, French"
          autoFocus
          className="w-full text-[13px] px-3 py-2 rounded-md border border-slate/25 bg-paper text-ink focus:outline-none focus:ring-2 focus:ring-plum/30"
        />
        {loading && <p className="text-[12px] text-slate mt-2">Searching…</p>}
        {err && <p className="text-[12px] text-apricot mt-2">{err}</p>}
        {!loading && !err && query.trim() && options.length === 0 && (
          <p className="text-[12px] text-slate mt-2">No languages found. Try a different term.</p>
        )}
        {options.length > 0 && (
          <div className="mt-2 max-h-56 overflow-y-auto rounded-md border border-slate/15 divide-y divide-slate/10">
            {options.map((r) => (
              <button
                key={r.key}
                type="button"
                onClick={() => add(r)}
                className="w-full text-left px-3 py-2 hover:bg-plum/5 transition-colors text-[13px] text-ink"
              >
                {r.name}
              </button>
            ))}
          </div>
        )}
      </div>
    </PlanFieldModal>
  );
}
