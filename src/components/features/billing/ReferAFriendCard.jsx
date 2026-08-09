"use client";

import { useState } from "react";
import { ClipboardDocumentIcon, CheckIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/Button";
import ReferralHistoryModal from "@/components/features/billing/ReferralHistoryModal";
import { REFERRAL_REWARD, REFERRAL_FRIEND_REWARD, REFERRAL_HOLD_DAYS } from "@/lib/billing/creditConfig";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Refer-a-friend card. Sends an invite email with the user's referral link, and
 * offers a copyable link.
 *
 * The copy states the HOLD and the refund condition outright. A reward that
 * silently fails to arrive, or quietly disappears, is what turns a referral
 * program into a support thread — the terms belong on the card, not in a FAQ.
 */
// Defaults read config rather than literals — a hardcoded copy silently went
// stale when the credit unit was rescaled.
export default function ReferAFriendCard({
  link,
  rewardCredits = REFERRAL_REWARD,
  friendCredits = REFERRAL_FRIEND_REWARD,
  holdDays = REFERRAL_HOLD_DAYS,
  bare = false,
}) {
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const valid = EMAIL_RE.test(email.trim());

  const sendInvite = async () => {
    setSending(true);
    setSent(false);
    try {
      const res = await fetch("/api/referrals/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      if (res.ok) {
        setSent(true);
        setEmail("");
      } else {
        const data = await res.json().catch(() => ({}));
        alert(data.error || "Couldn't send the invite.");
      }
    } finally {
      setSending(false);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link || "");
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked — no-op.
    }
  };

  return (
    <div className={`flex flex-col ${bare ? "" : "rounded-2xl border border-silver/30 p-5"}`}>
      <div className="flex items-end justify-between gap-2">
        <span className="font-medium text-ink">Refer a friend</span>
        <button
          type="button"
          onClick={() => setShowHistory(true)}
          className="text-xs text-plum hover:underline"
        >
          Credits earned
        </button>
      </div>
      <p className="text-sm text-slate mt-1">
        You both get credits when a friend you invite subscribes to a plan. They get
        {" "}{friendCredits.toLocaleString()} right away. Your {rewardCredits.toLocaleString()} arrives
        {" "}{holdDays} days later, if their payment isn't refunded.
      </p>

      <button
        type="button"
        onClick={copyLink}
        disabled={!link}
        className="flex items-center gap-1.5 text-sm text-plum hover:underline mt-4 self-start disabled:opacity-50"
      >
        {copied ? <CheckIcon className="w-4 h-4" /> : <ClipboardDocumentIcon className="w-4 h-4" />}
        {copied ? "Link copied" : "Copy referral link"}
      </button>

      <div className="flex items-center gap-2 mt-3">
        <input
          type="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setSent(false);
          }}
          placeholder="friend@email.com"
          className="flex-1 min-w-0 rounded-xl border border-silver/40 px-3 py-2.5 text-sm text-ink bg-transparent outline-none focus:border-plum/50 transition-colors"
        />
        <Button variant="outline-plum" loading={sending} disabled={sending || !valid} onClick={sendInvite}>
          Send
        </Button>
      </div>
      {sent ? <div className="text-xs text-plum mt-2">Invite sent.</div> : null}

      <ReferralHistoryModal isOpen={showHistory} onClose={() => setShowHistory(false)} />
    </div>
  );
}
