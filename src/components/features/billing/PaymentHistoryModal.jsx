"use client";

import { useEffect, useState } from "react";
import { ArrowDownTrayIcon } from "@heroicons/react/24/outline";
import { Modal } from "@/components/ui/Modal";

/**
 * Billing history — payments (Pro subscriptions, credit top-ups) and promotional
 * credit grants (signup gift, referral reward, Pro bonus). Paid payments link to
 * a downloadable Stripe invoice / receipt; grants have no invoice.
 */
export default function PaymentHistoryModal({ isOpen, onClose }) {
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    fetch("/api/billing/history")
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => setItems(d.items || []))
      .finally(() => setLoading(false));
  }, [isOpen]);

  const fmtDate = (d) =>
    new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  const amount = (it) =>
    it.kind === "payment" ? `$${it.amountUsd.toFixed(2)}` : `+${it.credits.toLocaleString()} credits`;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Billing history" showCloseButton maxWidth="max-w-lg">
      {loading ? (
        <div className="py-6 text-sm text-slate">Loading...</div>
      ) : items.length === 0 ? (
        <div className="py-6 text-sm text-slate">No billing history yet.</div>
      ) : (
        <div className="divide-y divide-silver/30 max-h-[60vh] overflow-y-auto">
          {items.map((it, i) => {
            const inner = (
              <>
                <div className="min-w-0">
                  <div className="text-sm text-ink truncate">{it.label}</div>
                  <div className="text-xs text-slate mt-0.5">
                    {fmtDate(it.date)}
                    {it.status && it.status !== "paid" ? ` · ${it.status.replace(/_/g, " ")}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className={`text-sm ${it.kind === "grant" ? "text-plum" : "text-ink"}`}>
                    {amount(it)}
                  </span>
                  {it.downloadable ? (
                    <ArrowDownTrayIcon className="w-4 h-4 text-slate" />
                  ) : (
                    <span className="w-4" />
                  )}
                </div>
              </>
            );
            return it.downloadable ? (
              <a
                key={i}
                href={`/api/billing/invoice/${it.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-4 py-3 -mx-2 px-2 rounded-lg hover:bg-coal/5 transition-colors"
              >
                {inner}
              </a>
            ) : (
              <div key={i} className="flex items-center justify-between gap-4 py-3">
                {inner}
              </div>
            );
          })}
        </div>
      )}
      <p className="text-xs text-slate mt-4">
        Only paid invoices can be downloaded. Gift, referral, and bonus credits have no invoice.
      </p>
    </Modal>
  );
}
