"use client";

export default function FieldShell({ label, hint, saving, error, children }) {
  return (
    <label className="block">
      <div className="flex items-baseline justify-between mb-1">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate/70">{label}</span>
        {saving && <span className="text-[10px] text-slate/45">saving…</span>}
        {error && !saving && <span className="text-[10px] text-red-600">{error}</span>}
      </div>
      {children}
      {hint && <p className="mt-1 text-[10px] text-slate/55 leading-tight">{hint}</p>}
    </label>
  );
}
