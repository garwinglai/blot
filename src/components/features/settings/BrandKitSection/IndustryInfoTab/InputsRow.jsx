"use client";

function NumberField({ prefix, suffix, value, onCommit, placeholder, step = "1", min = "0", max }) {
  function handleBlur(e) {
    const n = parseFloat(e.target.value);
    if (isNaN(n) || n <= 0 || (max != null && n > parseFloat(max))) {
      onCommit(null);
      return;
    }
    onCommit(n);
  }
  return (
    <div className="relative">
      {prefix && (
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate text-sm">{prefix}</span>
      )}
      <input
        type="number"
        step={step}
        min={min}
        max={max}
        defaultValue={value ?? ""}
        key={value ?? ""}
        onBlur={handleBlur}
        onKeyDown={(e) => e.key === "Enter" && e.target.blur()}
        placeholder={placeholder}
        className={`w-full rounded-lg border border-slate/10 bg-white/40 py-2 ${prefix ? "pl-7" : "pl-3"} ${suffix ? "pr-7" : "pr-3"} text-sm text-ink placeholder:text-slate/40 focus:outline-none focus:ring-1 focus:ring-plum/30`}
      />
      {suffix && (
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate text-sm">{suffix}</span>
      )}
    </div>
  );
}

export default function InputsRow({
  dailyDollars,
  onDailyChange,
  aovCents,
  marginPercent,
  onAovChange,
  onMarginChange,
}) {
  return (
    <div className="grid grid-cols-3 gap-3 mb-5">
      <label className="block">
        <span className="text-xs text-slate uppercase tracking-wide">Daily budget</span>
        <div className="mt-1">
          <NumberField
            prefix="$"
            value={dailyDollars}
            onCommit={onDailyChange}
            placeholder="e.g. 20"
            step="1"
          />
        </div>
      </label>

      <label className="block">
        <span className="text-xs text-slate uppercase tracking-wide">Avg order value</span>
        <div className="mt-1">
          <NumberField
            prefix="$"
            value={aovCents ? Number((aovCents / 100).toFixed(2)) : null}
            onCommit={(n) => onAovChange(n == null ? null : Math.round(n * 100))}
            placeholder="—"
            step="0.01"
          />
        </div>
      </label>

      <label className="block">
        <span className="text-xs text-slate uppercase tracking-wide">Profit margin</span>
        <div className="mt-1">
          <NumberField
            suffix="%"
            value={marginPercent ?? null}
            onCommit={onMarginChange}
            placeholder="—"
            step="1"
            max="100"
          />
        </div>
      </label>
    </div>
  );
}
