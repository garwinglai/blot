"use client";

function VerdictBanner({ breakEvenCpa, industryCpa }) {
  if (!breakEvenCpa || !industryCpa) return null;

  let barColor, textClass, text;
  if (breakEvenCpa > industryCpa * 1.5) {
    barColor = "bg-plum";
    textClass = "text-ink/80";
    text =
      "Your margin supports ads comfortably. Start with a small daily budget and scale as you see results.";
  } else if (breakEvenCpa > industryCpa) {
    barColor = "bg-apricot";
    textClass = "text-ink/80";
    text =
      "Your margin is tight for ads. Focus on strong creative and precise targeting to stay profitable.";
  } else {
    barColor = "bg-apricot";
    textClass = "text-ink font-medium";
    text =
      "Your margin doesn't support typical ad costs. Consider raising prices or optimizing for leads instead of direct sales.";
  }

  return (
    <div className={`mt-3 flex gap-3 rounded-lg py-1`}>
      <div className={`w-1 shrink-0 rounded-full ${barColor}`} />
      <p className={`text-xs leading-relaxed py-1 ${textClass}`}>{text}</p>
    </div>
  );
}

export default function BusinessInputs({
  aovCents,
  marginPercent,
  industryCpaCents,
  onAovChange,
  onMarginChange,
}) {
  const aovDollars = aovCents ? (aovCents / 100).toFixed(2) : "";
  const isPersonalized = aovCents > 0 && marginPercent > 0;
  const breakEvenCpaCents = isPersonalized ? Math.round(aovCents * (marginPercent / 100)) : null;

  function handleAovBlur(e) {
    const dollars = parseFloat(e.target.value);
    if (isNaN(dollars) || dollars <= 0) {
      onAovChange(null);
      return;
    }
    onAovChange(Math.round(dollars * 100));
  }

  function handleMarginBlur(e) {
    const pct = parseFloat(e.target.value);
    if (isNaN(pct) || pct <= 0 || pct > 100) {
      onMarginChange(null);
      return;
    }
    onMarginChange(pct);
  }

  return (
    <div className="mb-4">
      <p className="text-sm text-slate mb-6">
        Add your product price and margin to see personalized break-even estimates.
      </p>

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="text-xs text-slate uppercase tracking-wide">Avg product price</span>
          <div className="relative mt-1">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate text-sm">$</span>
            <input
              type="number"
              step="0.01"
              min="0"
              defaultValue={aovDollars}
              onBlur={handleAovBlur}
              onKeyDown={(e) => e.key === "Enter" && e.target.blur()}
              placeholder="—"
              className="w-full rounded-lg border border-slate/10 bg-white/40 py-2 pl-7 pr-3 text-sm text-ink placeholder:text-slate/40 focus:outline-none focus:ring-1 focus:ring-plum/30"
            />
          </div>
        </label>
        <label className="block">
          <span className="text-xs text-slate uppercase tracking-wide">Profit margin</span>
          <div className="relative mt-1">
            <input
              type="number"
              step="1"
              min="0"
              max="100"
              defaultValue={marginPercent ?? ""}
              onBlur={handleMarginBlur}
              onKeyDown={(e) => e.key === "Enter" && e.target.blur()}
              placeholder="—"
              className="w-full rounded-lg border border-slate/10 bg-white/40 py-2 px-3 pr-7 text-sm text-ink placeholder:text-slate/40 focus:outline-none focus:ring-1 focus:ring-plum/30"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate text-sm">%</span>
          </div>
        </label>
      </div>
      <div className="my-4">
        <h2>Your numbers</h2>
        <VerdictBanner breakEvenCpa={breakEvenCpaCents} industryCpa={industryCpaCents} />
      </div>
    </div>
  );
}
