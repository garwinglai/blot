// One labeled credit bar. Gray track, plum fill that grows with usage — same
// read as the bars in Billing settings, sized for the dock popover.
export default function UsageBar({ title, left, pct, pctLabel, note }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[13px] font-medium text-ink">{title}</span>
        <span className="text-xs text-slate">{left}</span>
      </div>
      <div className="h-1.5 rounded-full bg-coal/30 overflow-hidden mt-2">
        <div
          className="h-full rounded-full bg-plum transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="flex items-center justify-between gap-3 text-[11px] text-slate mt-1.5">
        <span>{pctLabel}% used</span>
        {note ? <span>{note}</span> : null}
      </div>
    </div>
  );
}
