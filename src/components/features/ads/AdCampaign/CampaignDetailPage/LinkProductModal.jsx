"use client";

import { useState } from "react";
import { useProducts } from "@/hooks";
import { ModalPortal } from "@/components/ui";
import { XMarkIcon, MagnifyingGlassIcon } from "@heroicons/react/24/outline";

function money(cents) {
  if (cents == null) return null;
  return `$${(cents / 100).toFixed(2)}`;
}

/**
 * Pick the product a campaign is selling. Linking a product whose margin is known
 * is what lets the analysis judge real profit (not just return on ad spend). On
 * pick we PATCH the campaign's product_id; the parent re-runs the analysis.
 */
export default function LinkProductModal({ currentProductId, onLink, onClose }) {
  const { products, isLoading } = useProducts();
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(null);

  const q = query.trim().toLowerCase();
  const filtered = q ? products.filter((p) => p.title?.toLowerCase().includes(q)) : products;

  async function handlePick(p) {
    setSaving(p.dbId);
    await onLink(p.dbId);
    setSaving(null);
  }

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-ink/30 px-4" onClick={onClose}>
      <div className="w-full max-w-md bg-paper rounded-xl shadow-xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate/10">
          <div>
            <h2 className="text-[15px] font-medium text-ink">Link a product</h2>
            <p className="text-[12px] text-slate/60 mt-0.5">So I can judge profit, not just return on ad spend.</p>
          </div>
          <button type="button" onClick={onClose} className="text-slate hover:text-ink shrink-0">
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-slate/10">
          <div className="flex items-center gap-2 bg-slate/5 rounded-lg px-3 py-2">
            <MagnifyingGlassIcon className="w-4 h-4 text-slate/50" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search products"
              className="flex-1 bg-transparent text-[13px] text-ink placeholder:text-slate/50 outline-none"
            />
          </div>
        </div>

        <div className="max-h-80 overflow-y-auto">
          {isLoading ? (
            <p className="text-[13px] text-slate/60 px-5 py-6 text-center">Loading products...</p>
          ) : filtered.length === 0 ? (
            <p className="text-[13px] text-slate/60 px-5 py-6 text-center">
              {products.length === 0 ? "No products imported yet." : "No products match that search."}
            </p>
          ) : (
            filtered.map((p) => {
              const img = p.images?.[0]?.thumb_url || p.images?.[0]?.url || null;
              const hasMargin = p.margin_percent != null;
              return (
                <button
                  key={p.dbId}
                  type="button"
                  onClick={() => handlePick(p)}
                  disabled={!!saving}
                  className={`w-full flex items-center gap-3 px-5 py-3 text-left hover:bg-slate/5 transition-colors disabled:opacity-50 ${
                    p.dbId === currentProductId ? "bg-plum/5" : ""
                  }`}
                >
                  <div className="w-10 h-10 rounded-md bg-slate/10 overflow-hidden shrink-0">
                    {img && <img src={img} alt="" className="w-full h-full object-cover" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-medium text-ink truncate">{p.title}</p>
                    <p className="text-[12px] text-slate/60">
                      {money(p.price_cents) || "No price"}
                      {hasMargin ? ` · ${p.margin_percent}% margin` : " · margin missing"}
                    </p>
                  </div>
                  {saving === p.dbId && <span className="text-[12px] text-slate/60 shrink-0">...</span>}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
