"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import ReferralEarned from "@/components/features/billing/ReferralEarned";
import { REFERRAL_HOLD_DAYS } from "@/lib/billing/creditConfig";

/**
 * Referral history — friends who signed up via the user's link, their current
 * plan, and the credits earned (friends who subscribed to any paid plan).
 * Totals at the top. This is the REFERRER's half of the reward only; the
 * friend's half lands in their own account, not here.
 */
export default function ReferralHistoryModal({ isOpen, onClose }) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    fetch("/api/referrals")
      .then((r) => (r.ok ? r.json() : null))
      .then(setData)
      .finally(() => setLoading(false));
  }, [isOpen]);

  const referrals = data?.referrals || [];

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Credits earned" showCloseButton maxWidth="max-w-lg">
      <div className="flex items-baseline gap-2">
        <span className="text-3xl font-semibold text-ink tabular-nums">
          {(data?.totalEarned || 0).toLocaleString()}
        </span>
        <span className="text-sm text-slate">credits earned</span>
      </div>
      <p className="text-sm text-slate mt-1 mb-5">
        From friends who subscribed to a plan. Credits arrive {REFERRAL_HOLD_DAYS} days after they pay.
      </p>

      {loading ? (
        <div className="py-6 text-sm text-slate">Loading...</div>
      ) : referrals.length === 0 ? (
        <div className="py-6 text-sm text-slate">No referrals yet. Invite a friend to get started.</div>
      ) : (
        <div>
          <div className="grid grid-cols-[1fr_auto_5rem] gap-4 pb-2 text-xs text-slate border-b border-silver/30">
            <span>Friend</span>
            <span>Plan</span>
            <span className="text-right">Earned</span>
          </div>
          <div className="divide-y divide-silver/30 max-h-[50vh] overflow-y-auto">
          {referrals.map((r, i) => (
            <div key={i} className="grid grid-cols-[1fr_auto_5rem] gap-4 items-center py-2.5 text-sm">
              <span className="truncate text-ink">{r.email}</span>
              <span className="text-slate">{r.plan}</span>
              <span className="text-right">
                <ReferralEarned referral={r} />
              </span>
            </div>
          ))}
          </div>
        </div>
      )}
    </Modal>
  );
}
