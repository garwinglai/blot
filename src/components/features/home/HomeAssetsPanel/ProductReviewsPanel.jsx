"use client";

import { useState, useCallback } from "react";
import { mutate as globalMutate } from "swr";
import { ArrowLeftIcon, StarIcon, TrashIcon, PlusIcon } from "@heroicons/react/24/solid";
import { StarIcon as StarOutlineIcon, CheckBadgeIcon } from "@heroicons/react/24/outline";
import { useProductReviews } from "@/hooks/products/useProductReviews";

/**
 * Single-product reviews screen. Renders as a full swap of the product
 * table when the user clicks a row's review chip — keeps the panel
 * focused on one product at a time instead of opening a modal.
 *
 * Sections:
 *  1. Header: ← Products + product name
 *  2. Summary card: large stars, average, count, 5→1 distribution bars,
 *     themes (when present from the future LLM-derived sync).
 *  3. Add-review form: rating selector + body + optional reviewer name.
 *     Manual entry covers us until the Shopify reviews sync ships.
 *  4. Review list: most-recent-first, delete on hover.
 */
export default function ProductReviewsPanel({ product, onBack }) {
  const productId = product?.id;
  const { reviews, summary, isLoading, refresh } = useProductReviews(productId, { limit: 200 });

  const [rating, setRating] = useState(5);
  const [body, setBody] = useState("");
  const [reviewerName, setReviewerName] = useState("");
  const [verified, setVerified] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const handleSubmit = useCallback(async (e) => {
    e.preventDefault();
    if (!productId || !body.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/product-reviews/${productId}/manual`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating,
          body: body.trim(),
          reviewer_name: reviewerName.trim() || null,
          reviewer_verified: verified,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Failed (${res.status})`);
      setBody("");
      setReviewerName("");
      setVerified(false);
      setRating(5);
      await refresh();
      // Bust the products list so the row chip re-reads the new summary.
      globalMutate("shopify-products");
    } catch (err) {
      setError(err?.message || "Failed to save review");
    } finally {
      setSaving(false);
    }
  }, [productId, rating, body, reviewerName, verified, saving, refresh]);

  const handleDelete = useCallback(async (reviewId) => {
    if (!productId || deletingId) return;
    setDeletingId(reviewId);
    try {
      const res = await fetch(`/api/product-reviews/${productId}/${reviewId}`, { method: "DELETE" });
      if (res.ok) {
        await refresh();
        globalMutate("shopify-products");
      }
    } finally {
      setDeletingId(null);
    }
  }, [productId, deletingId, refresh]);

  const count = summary?.count || 0;
  const avg = summary?.avg_rating || 0;
  const distribution = summary?.distribution || { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="shrink-0 px-3 py-2 border-b border-slate/10 flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1 px-1.5 py-1 text-[11px] text-slate/70 hover:text-plum rounded hover:bg-slate/5 transition-colors"
        >
          <ArrowLeftIcon className="w-3 h-3" />
          Products
        </button>
        <span className="text-slate/30">/</span>
        <span className="text-[12px] font-medium text-ink truncate">
          {product?.title || product?.product_name || "Product"}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto">
        {/* Summary card */}
        <div className="px-4 py-4 border-b border-slate/10">
          <div className="flex items-start gap-6">
            <div className="shrink-0 text-center">
              <p className="text-[28px] font-semibold text-ink leading-none">
                {count > 0 ? avg.toFixed(1) : "—"}
              </p>
              <div className="flex items-center justify-center gap-0.5 mt-1.5">
                {[1, 2, 3, 4, 5].map((i) =>
                  i <= Math.round(avg) ? (
                    <StarIcon key={i} className="w-3.5 h-3.5 text-apricot" />
                  ) : (
                    <StarOutlineIcon key={i} className="w-3.5 h-3.5 text-slate/30" />
                  )
                )}
              </div>
              <p className="text-[11px] text-slate/60 mt-1.5">
                {count} review{count === 1 ? "" : "s"}
              </p>
            </div>

            <div className="flex-1 min-w-0 space-y-1">
              {[5, 4, 3, 2, 1].map((k) => {
                const n = distribution[k] || 0;
                const pct = count > 0 ? (n / count) * 100 : 0;
                return (
                  <div key={k} className="flex items-center gap-2 text-[11px] text-slate/70">
                    <span className="w-2 text-right">{k}</span>
                    <StarIcon className="w-2.5 h-2.5 text-apricot shrink-0" />
                    <div className="flex-1 h-1.5 bg-slate/8 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-apricot rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-6 text-right tabular-nums text-slate/50">{n}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Themes — placeholder for the future LLM-derived extraction. */}
          {(summary?.top_praise_themes?.length > 0 || summary?.top_complaint_themes?.length > 0) && (
            <div className="mt-4 pt-4 border-t border-slate/10 grid grid-cols-2 gap-4">
              {summary?.top_praise_themes?.length > 0 && (
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-slate/45 mb-1.5">Praise</p>
                  <div className="flex flex-wrap gap-1">
                    {summary.top_praise_themes.map((t, i) => (
                      <span key={i} className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {summary?.top_complaint_themes?.length > 0 && (
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-slate/45 mb-1.5">Complaints</p>
                  <div className="flex flex-wrap gap-1">
                    {summary.top_complaint_themes.map((t, i) => (
                      <span key={i} className="text-[10px] px-1.5 py-0.5 rounded bg-apricot/10 text-apricot">
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Add review form */}
        <form onSubmit={handleSubmit} className="px-4 py-4 border-b border-slate/10 space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-medium text-ink">Add a review</p>
            <div className="flex items-center gap-1" aria-label="Rating">
              {[1, 2, 3, 4, 5].map((i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setRating(i)}
                  className="hover:scale-110 transition-transform"
                  aria-label={`${i} star${i === 1 ? "" : "s"}`}
                >
                  {i <= rating ? (
                    <StarIcon className="w-4 h-4 text-apricot" />
                  ) : (
                    <StarOutlineIcon className="w-4 h-4 text-slate/30 hover:text-apricot" />
                  )}
                </button>
              ))}
            </div>
          </div>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="What did the customer say? Paste a real review verbatim where you can — Blot uses the wording for social-proof angles."
            rows={3}
            className="w-full px-2.5 py-1.5 text-[12px] bg-slate/5 border border-slate/12 rounded-lg text-ink placeholder:text-slate/40 outline-none focus:border-plum/40 transition-colors resize-none"
          />
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={reviewerName}
              onChange={(e) => setReviewerName(e.target.value)}
              placeholder="Reviewer name (optional)"
              className="flex-1 px-2.5 py-1.5 text-[12px] bg-slate/5 border border-slate/12 rounded-lg text-ink placeholder:text-slate/40 outline-none focus:border-plum/40 transition-colors"
            />
            <label className="flex items-center gap-1.5 text-[11px] text-slate/70 cursor-pointer">
              <input
                type="checkbox"
                checked={verified}
                onChange={(e) => setVerified(e.target.checked)}
                className="rounded border-slate/40 text-plum focus:ring-plum w-3 h-3"
              />
              Verified
            </label>
          </div>
          {error && <p className="text-[11px] text-apricot">{error}</p>}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!body.trim() || saving}
              className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-white bg-coal hover:bg-coal/85 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors"
            >
              <PlusIcon className="w-3 h-3" />
              {saving ? "Saving…" : "Add review"}
            </button>
          </div>
        </form>

        {/* Review list */}
        <div>
          {isLoading ? (
            <p className="px-4 py-6 text-center text-[12px] text-slate/50">Loading reviews…</p>
          ) : reviews.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <p className="text-[12px] text-slate/50">No reviews yet.</p>
              <p className="text-[11px] text-slate/40 mt-1">
                Add one above so Blot has real customer language for social-proof ads.
              </p>
            </div>
          ) : (
            reviews.map((r) => (
              <div
                key={r.id}
                className="px-4 py-3 border-b border-slate/8 hover:bg-slate/4 group relative"
              >
                <div className="flex items-center gap-2 mb-1">
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((i) =>
                      i <= r.rating ? (
                        <StarIcon key={i} className="w-3 h-3 text-apricot" />
                      ) : (
                        <StarOutlineIcon key={i} className="w-3 h-3 text-slate/30" />
                      )
                    )}
                  </div>
                  {r.reviewer_name && (
                    <span className="text-[11px] font-medium text-ink">{r.reviewer_name}</span>
                  )}
                  {r.reviewer_verified && (
                    <span className="flex items-center gap-0.5 text-[10px] text-emerald-700">
                      <CheckBadgeIcon className="w-3 h-3" />
                      verified
                    </span>
                  )}
                  {r.source && r.source !== "manual" && (
                    <span className="text-[10px] text-slate/40 capitalize">· {r.source}</span>
                  )}
                  {r.reviewed_at && (
                    <span className="ml-auto text-[10px] text-slate/40">
                      {new Date(r.reviewed_at).toLocaleDateString()}
                    </span>
                  )}
                </div>
                <p className="text-[12px] text-slate leading-relaxed pr-6">{r.body}</p>
                <button
                  type="button"
                  onClick={() => handleDelete(r.id)}
                  disabled={deletingId === r.id}
                  className="absolute right-3 top-3 p-1 rounded text-slate/40 hover:text-apricot hover:bg-apricot/10 opacity-0 group-hover:opacity-100 transition-opacity"
                  aria-label="Delete review"
                >
                  <TrashIcon className="w-3 h-3" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
