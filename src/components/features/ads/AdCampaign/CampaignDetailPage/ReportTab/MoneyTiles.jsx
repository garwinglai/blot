"use client";

/**
 * A leads campaign's money as three tiles: spent, how many, what each cost.
 *
 * ⚠️ THE WARNING RIDES ON THE TILE IT BREAKS. When the counts contradict each other or are too few,
 * the count and the cost say so right under their own number, so nobody reads a cost per lead off
 * a page that elsewhere says the lead count is wrong. Color only appears when a goal makes the
 * cost a verdict: sage under it, apricot over it.
 */
const money = (c) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function MoneyTiles({ m }) {
  const one = m.resultNoun.replace(/s$/, "");
  const shaky = m.countsDisagree ? "Count doesn't add up" : m.lowConfidence ? "Too few to judge yet" : null;
  const judged = !shaky && m.goalCostCents && m.costPerResultCents != null;
  const costTone = !judged ? "text-ink" : m.costPerResultCents <= m.goalCostCents ? "text-sage-deep" : "text-apricot-deep";
  const costNote = m.countsDisagree
    ? "Not reliable yet"
    : m.lowConfidence
      ? "Settles as more come in"
      : m.goalCostCents
        ? `Aiming for ${money(m.goalCostCents)}`
        : null;

  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-2.5">
      <Tile label="Spent" value={money(m.spendCents)} note={m.daysWithSpend ? `Over ${m.daysWithSpend} ${m.daysWithSpend === 1 ? "day" : "days"} of delivery` : null} />
      <Tile label={m.resultNoun.charAt(0).toUpperCase() + m.resultNoun.slice(1)} value={m.results.toLocaleString()} note={shaky} warn={!!m.countsDisagree} />
      {m.costPerResultCents != null && (
        <Tile label={`Cost per ${one}`} value={money(m.costPerResultCents)} tone={costTone} note={costNote} warn={!!m.countsDisagree} />
      )}
    </div>
  );
}

function Tile({ label, value, note = null, tone = "text-ink", warn = false }) {
  return (
    <div className="rounded-xl bg-card px-4 py-3">
      <p className="text-[11.5px] text-slate">{label}</p>
      <p className={`mt-1 text-[22px] font-semibold leading-none tracking-tight tabular-nums ${tone}`}>{value}</p>
      {note && <p className={`mt-1.5 text-[11.5px] ${warn ? "text-amber-deep" : "text-slate"}`}>{note}</p>}
    </div>
  );
}
