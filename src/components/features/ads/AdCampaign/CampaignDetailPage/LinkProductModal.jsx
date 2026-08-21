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
 * pick we PATCH the campaign's product_id; the parent then offers to re-analyze.
 *
 * `onLink` resolves false when the save failed, so the row stops spinning and the
 * failure shows here instead of the modal closing as if it worked.
 */
export default function LinkProductModal({ currentProductId, onLink, onClose }) {
  const { products, isLoading } = useProducts();
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(null);
  const [failed, setFailed] = useState(false);

  const q = query.trim().toLowerCase();
  const filtered = q ? products.filter((p) => p.title?.toLowerCase().includes(q)) : products;

  async function handlePick(p) {
    if (saving) return;
    // `null` is the unlink row below. It shares this path so a failed unlink
    // reports itself exactly like a failed link rather than closing silently.
    setSaving(p ? p.dbId : "__none__");
    setFailed(false);
    const ok = await onLink(p ? p.dbId : null);
    // On success the parent unmounts this modal, so only the failure path needs
    // to put the list back in a usable state.
    if (ok === false) {
      setSaving(null);
      setFailed(true);
    }
  }

  // Closing mid-save would leave the user unsure whether the link took.
  const requestClose = () => {
    if (!saving) onClose();
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-ink/30 px-4" onClick={requestClose}>
      <div className="w-full max-w-md bg-paper rounded-xl shadow-xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate/10">
          <div>
            <h2 className="text-[15px] font-medium text-ink">Link a product</h2>
            <p className="text-[12px] text-slate/60 mt-0.5">So I can judge profit, not just return on ad spend.</p>
          </div>
          <button
            type="button"
            onClick={requestClose}
            disabled={!!saving}
            className="text-slate hover:text-ink shrink-0 disabled:opacity-40 disabled:hover:text-slate"
          >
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
              disabled={isLoading || !!saving}
              placeholder="Search products"
              className="flex-1 bg-transparent text-[13px] text-ink placeholder:text-slate/50 outline-none disabled:cursor-not-allowed"
            />
          </div>
        </div>

        {failed && (
          <p className="px-5 py-2.5 text-[12px] text-apricot border-b border-slate/10">
            That didn&apos;t save. Check your connection and pick again.
          </p>
        )}

        <div className="max-h-80 overflow-y-auto">
          {/* Unlinking lives here rather than as a trash icon in the header:
              it is rare, it is destructive, and this is the one screen where
              the alternatives to it are already on show. Only offered when
              something is actually linked. */}
          {currentProductId && (
            <button
              type="button"
              onClick={() => handlePick(null)}
              disabled={!!saving}
              aria-busy={saving === "__none__" || undefined}
              className={`w-full flex items-center gap-3 px-5 py-3 text-left border-b border-slate/10 transition-colors ${
                saving && saving !== "__none__" ? "opacity-40" : "hover:bg-slate/5"
              } ${saving ? "cursor-not-allowed" : ""}`}
            >
              <div className="w-10 h-10 rounded-md border border-dashed border-slate/30 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-medium text-ink">No product</p>
                <p className="text-[12px] text-slate/60">Profit reads as return on ad spend only.</p>
              </div>
              {saving === "__none__" && (
                <span className="flex items-center gap-2 shrink-0 text-[12px] text-slate/60">
                  <span className="w-3.5 h-3.5 rounded-full border-2 border-slate/25 border-t-plum animate-spin" />
                  Unlinking
                </span>
              )}
            </button>
          )}
          {isLoading ? (
            // Skeleton rows in the shape of the real list, so the modal doesn't
            // jump height the moment the products land.
            <div aria-busy="true" aria-label="Loading products">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-3 px-5 py-3">
                  <div className="w-10 h-10 rounded-md bg-slate/10 animate-pulse shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-2/5 rounded bg-slate/10 animate-pulse" />
                    <div className="h-2.5 w-1/4 rounded bg-slate/10 animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <p className="text-[13px] text-slate/60 px-5 py-6 text-center">
              {products.length === 0 ? "No products imported yet." : "No products match that search."}
            </p>
          ) : (
            filtered.map((p) => {
              const img = p.images?.[0]?.thumb_url || p.images?.[0]?.url || null;
              const hasMargin = p.margin_percent != null;
              // While one row saves, it stays at full strength and the rest fade
              // back — the eye lands on the product actually being linked.
              const isSaving = saving === p.dbId;
              return (
                <button
                  key={p.dbId}
                  type="button"
                  onClick={() => handlePick(p)}
                  disabled={!!saving}
                  aria-busy={isSaving || undefined}
                  className={`w-full flex items-center gap-3 px-5 py-3 text-left transition-colors ${
                    saving && !isSaving ? "opacity-40" : "hover:bg-slate/5"
                  } ${saving ? "cursor-not-allowed" : ""} ${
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
                  {isSaving && (
                    <span className="flex items-center gap-2 shrink-0 text-[12px] text-slate/60">
                      <span className="w-3.5 h-3.5 rounded-full border-2 border-slate/25 border-t-plum animate-spin" />
                      Linking
                    </span>
                  )}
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
