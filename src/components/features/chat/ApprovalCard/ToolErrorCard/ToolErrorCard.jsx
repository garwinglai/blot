"use client";

export default function ToolErrorCard({ toolError }) {
  if (!toolError?.error) return null;

  const { error, suggestion } = toolError;

  return (
    <div className="mt-2 rounded-lg border border-apricot/40 bg-apricot/5 overflow-hidden">
      <div className="px-3 py-2.5">
        <p className="text-xs font-medium text-apricot">Couldn&apos;t complete</p>
        <p className="mt-0.5 text-xs text-ink">{error}</p>
        {suggestion && (
          <p className="mt-1 text-[11px] text-slate/80">Try: {suggestion}</p>
        )}
      </div>
    </div>
  );
}
