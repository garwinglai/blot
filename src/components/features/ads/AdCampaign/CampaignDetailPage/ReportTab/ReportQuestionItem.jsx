"use client";

import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { useMoney } from "@/contexts/CurrencyContext";
import { MoveOrdinal, AskBlotButton, DismissMoveModal, CardAge, sendToBlot, withTopic } from "./reportMoveParts";
import { patchLedger } from "./ledgerApi";

// What the field hints, by the unit the analyzer said the answer is in.
const PLACEHOLDER = { ratio: "For example, 25%", dollars: "For example, $250", number: "For example, 3" };

/**
 * Blot's recommended answer, written the way the owner would type it, so accepting it is one press.
 * Dollars arrive as dollars (the analyzer's unit) and show in the account's currency. A ratio may
 * arrive as 0.25 or as 25, and reads as a percent either way.
 */
export function suggestedAnswer(value, kind, money) {
  if (!(Number(value) > 0)) return "";
  const v = Number(value);
  if (kind === "dollars") return money(Math.round(v * 100));
  if (kind === "ratio") return `${Math.round((v <= 1 ? v * 100 : v) * 10) / 10}%`;
  return String(v);
}

/**
 * A question Blot needs the owner to answer, answered right on the card.
 *
 * ⚠️ NO TRIP THROUGH CHAT. The answer saves straight to the ledger row, and a number the profit
 * math reads is parsed on the server (answerQuestion.js). Chat used to restate it and ask to save,
 * three turns for one number. Ask Blot is still here for "why do you need this?".
 */
export default function ReportQuestionItem({ item, campaignId, onStatusChange, ordinal = null }) {
  const { money } = useMoney();
  // Pre-filled with Blot's own recommendation when it made one (a goal it proposes, say).
  const [answer, setAnswer] = useState(() => suggestedAnswer(item.signal_data?.suggested_value, item.signal_data?.answer_kind, money));
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState(null);

  const handleChat = () => {
    setConfirmOpen(false);
    sendToBlot({ text: withTopic("Why do you need this?", item.title), campaignId, ledgerItemId: item.id, intent: "explain" });
  };

  async function save(body) {
    setSaving(true);
    setError(null);
    try {
      await patchLedger({ itemId: item.id, ...body });
      setConfirmOpen(false);
      onStatusChange?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (answer.trim()) save({ status: "answered", answer: answer.trim() });
  }

  return (
    <div className="flex gap-2.5">
      {ordinal && <MoveOrdinal n={ordinal} />}
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-semibold leading-snug text-ink">{item.title}</p>
        {item.detail && <p className="mt-1 text-[12px] text-ink/55 leading-relaxed">{item.detail}</p>}
        <form onSubmit={handleSubmit} className="mt-2.5 flex items-center gap-2">
          <Input
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder={PLACEHOLDER[item.signal_data?.answer_kind] || "Type your answer"}
            aria-label={`Your answer: ${item.title}`}
            disabled={saving}
            maxLength={1000}
            className="h-8 text-[13px]"
          />
          <button
            type="submit"
            disabled={saving || !answer.trim()}
            className="h-8 shrink-0 rounded-md bg-plum px-3 text-[12px] font-medium text-paper transition-colors hover:bg-plum/90 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Submit"}
          </button>
        </form>
        {error && !confirmOpen && <p className="mt-1.5 text-[11px] text-apricot">{error}</p>}
        <div className="mt-1.5 flex items-center gap-1">
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            className="rounded-md px-2 py-1 -ml-2 text-[12px] font-medium text-slate transition-colors hover:text-ink"
          >
            Not now
          </button>
          <AskBlotButton onClick={handleChat} className="ml-auto" />
        </div>
        <CardAge createdAt={item.created_at} />
      </div>

      <DismissMoveModal
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        heading="Skip this question?"
        title={item.title}
        note="Blot will stop asking and work without it. It won't ask again unless something changes."
        onAskBlot={handleChat}
        onConfirm={() => save({ status: "dismissed" })}
        loading={saving}
        error={error}
        confirmLabel="Skip"
      />
    </div>
  );
}
