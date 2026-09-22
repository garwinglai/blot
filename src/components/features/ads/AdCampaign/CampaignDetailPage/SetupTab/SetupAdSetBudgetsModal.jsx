"use client";

import { useSeedOnOpen } from "@/hooks/ui/useSeedOnOpen";
import PlanFieldModal from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/PlanFieldModal";
import { setBudget } from "./liveWrite";

const money = (cents) => `$${Math.round((cents || 0) / 100).toLocaleString()}`;
const dollars = (cents) => (cents > 0 ? String(Math.round(cents / 100)) : "");

/**
 * Every live ad set's budget in one panel — the live twin of AdSetBudgetsEditor, which is
 * where the draft edits the same thing.
 *
 * ⚠️ IT WRITES ONLY WHAT CHANGED, ONE AD SET AT A TIME, AND STOPS AT THE FIRST REFUSAL. Meta
 * has no campaign pot under ad set budgets, so this is not one save but several, and a
 * half-applied batch that reported success would leave the owner believing a split they do
 * not have. The ones already written stay written, which is why the error names them.
 *
 * ⚠️ THE 20% LINE IS NAMED, NEVER ENFORCED, the same as the single-budget modal. A jump over
 * about 20% restarts that ad set's learning phase, and sometimes that is exactly the intent.
 */
export default function SetupAdSetBudgetsModal({ isOpen, adSets = [], isDaily = true, onClose, onSaved }) {
  const current = adSets.map((a) => (isDaily ? a?.dailyBudget : a?.lifetimeBudget) || 0);
  const [draft, setDraft] = useSeedOnOpen(isOpen, current.map(dollars));

  const cents = draft.map((d) => Math.round((Number(String(d).replace(/[^0-9.]/g, "")) || 0) * 100));
  const total = cents.reduce((sum, c) => sum + c, 0);
  const everyFunded = cents.length > 0 && cents.every((c) => c > 0);
  const changedCount = cents.filter((c, i) => c !== current[i]).length;
  const jumps = cents.some((c, i) => current[i] > 0 && Math.abs((c - current[i]) / current[i]) > 0.2);

  async function save() {
    const done = [];
    for (let i = 0; i < adSets.length; i += 1) {
      if (cents[i] === current[i]) continue;
      try {
        await setBudget("adset", adSets[i].id, { newCents: cents[i], currentCents: current[i] });
        done.push(adSets[i].name);
      } catch (err) {
        const already = done.length ? ` ${done.join(" and ")} ${done.length === 1 ? "was" : "were"} already changed and stayed changed.` : "";
        throw new Error(`${adSets[i].name}: ${err.message}${already}`);
      }
    }
    onSaved?.();
  }

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Ad set budgets"
      description="Each ad set holds its own budget and keeps it, whether or not it is the one performing. Meta never moves money between them, so these amounts are exactly what each one spends."
      onSave={save}
      canSave={everyFunded && changedCount > 0}
      saveLabel="Save to Meta"
    >
      <div className="space-y-2.5">
        {adSets.map((adSet, i) => (
          <label key={adSet.id} className="block rounded-lg border border-hairline bg-card p-3">
            <span className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-[13.5px] font-medium text-ink">{adSet.name}</span>
              <span className="shrink-0 text-[12px] tabular-nums text-slate">
                {total > 0 ? `${Math.round((cents[i] / total) * 100)}% of spend` : "—"}
              </span>
            </span>
            <span className="mt-2 flex items-center gap-2 rounded-lg border border-hairline bg-paper px-3 py-2 focus-within:border-plum focus-within:ring-2 focus-within:ring-plum/30">
              <span className="text-[13.5px] text-slate">$</span>
              <input
                inputMode="decimal"
                value={draft[i] ?? ""}
                data-drawer-autofocus={i === 0 ? "" : undefined}
                onChange={(e) => setDraft(draft.map((d, j) => (j === i ? e.target.value : d)))}
                className="min-w-0 flex-1 bg-transparent text-[13.5px] tabular-nums text-ink focus:outline-none"
              />
              <span className="shrink-0 text-[13.5px] text-slate">{isDaily ? "per day" : "total"}</span>
            </span>
          </label>
        ))}
      </div>

      <div className="mt-4 rounded-xl border border-hairline bg-card p-4">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[13px] text-slate">The campaign spends</span>
          <span className="text-[17px] font-semibold tabular-nums text-ink">
            {money(total)} {isDaily ? "a day" : "over the run"}
          </span>
        </div>
        {changedCount > 0 && (
          <p className="mt-2 text-[12.5px] leading-relaxed text-slate">
            {jumps
              ? "One of these moves by more than about 20%, which restarts that ad set's learning phase. Smaller steps every couple of days avoid that."
              : "Small enough steps to keep Meta's learning intact."}
          </p>
        )}
      </div>

      {!everyFunded && (
        <p className="mt-3 text-[12.5px] leading-relaxed text-slate">
          Every ad set needs an amount above zero. Meta will not run one with nothing to spend.
        </p>
      )}
    </PlanFieldModal>
  );
}
