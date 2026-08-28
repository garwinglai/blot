"use client";

export default function FrequencyBadge({ frequency }) {
  if (!frequency) return <span className="text-slate">—</span>;

  const freqValue = parseFloat(frequency);

  if (freqValue >= 4) {
    return (
      <span className="inline-flex items-center gap-1 text-apricot-deep" title="Ad fatigue likely - consider new creatives">
        {freqValue.toFixed(1)}
        <WarningIcon />
      </span>
    );
  }

  if (freqValue >= 2.5) {
    return (
      <span className="text-amber-deep" title="Monitor frequency - approaching saturation">
        {freqValue.toFixed(1)}
      </span>
    );
  }

  return <span className="text-ink">{freqValue.toFixed(1)}</span>;
}

function WarningIcon() {
  return (
    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
    </svg>
  );
}
