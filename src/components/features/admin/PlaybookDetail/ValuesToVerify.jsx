"use client";

export default function ValuesToVerify({ values }) {
  if (!values || values.length === 0) {
    return <p className="text-sm text-slate">No values to verify.</p>;
  }

  return (
    <div className="flex flex-wrap gap-2">
      {values.map((v) => (
        <span
          key={v}
          className="px-2.5 py-1 text-xs font-mono bg-coal/5 text-ink/70 rounded-md border border-slate/15"
        >
          {v}
        </span>
      ))}
    </div>
  );
}
