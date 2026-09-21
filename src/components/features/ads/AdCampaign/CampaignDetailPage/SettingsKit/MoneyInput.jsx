"use client";

import { useEffect, useState } from "react";

/**
 * An amount in dollars, stored in cents, saved on blur or Enter.
 *
 * ⚠️ NO SAVE BUTTON, DELIBERATELY. Nothing on these pages reaches Meta before
 * launch, so a draft that needs confirming twice is ceremony. Blur commits;
 * anything that isn't a number puts the stored value back, so a half-typed
 * amount can never be what gets spent.
 *
 * `allowEmpty` is for optional ceilings like the spend cap, where clearing the
 * field means "no cap" rather than "zero".
 */
export default function MoneyInput({
  id, cents, onSave, prefix = "$", suffix = null, placeholder = "", allowEmpty = false, disabled = false,
}) {
  const show = (c) => (c > 0 ? String(Math.round(c / 100)) : "");
  const [text, setText] = useState(() => show(cents));
  useEffect(() => { setText(show(cents)); }, [cents]);

  const commit = () => {
    const clean = text.replace(/[^0-9.]/g, "");
    if (!clean) {
      if (allowEmpty && cents != null) onSave(null);
      else setText(show(cents));
      return;
    }
    const next = Math.round(Number(clean) * 100);
    if (!Number.isFinite(next) || next <= 0 || next === cents) {
      setText(show(cents));
      return;
    }
    onSave(next);
  };

  return (
    <div className={`flex items-center gap-2 rounded-lg border border-hairline bg-card px-3 py-2 ${
      disabled ? "opacity-60" : "focus-within:border-plum focus-within:ring-2 focus-within:ring-plum/30"
    }`}>
      <span className="text-[13.5px] text-slate">{prefix}</span>
      <input
        id={id}
        inputMode="decimal"
        value={text}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
        className="min-w-0 flex-1 bg-transparent text-[13.5px] tabular-nums text-ink focus:outline-none"
      />
      {suffix && <span className="shrink-0 text-[13.5px] text-slate">{suffix}</span>}
    </div>
  );
}
