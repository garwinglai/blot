// Mirrors the real approval card: recommendation header + Reject / Approve.
export default function MonitorVisual() {
  return (
    <div className="w-48 border border-ink/20 rounded-lg overflow-hidden">
      <div className="px-3 py-2.5 border-b border-slate/20 bg-slate/10 space-y-1.5">
        <div className="h-2 w-24 rounded-full bg-slate/30" />
        <div className="h-1.5 w-32 rounded-full bg-slate/15" />
      </div>
      <div className="px-3 py-2 flex justify-end gap-1.5">
        <span className="px-2.5 py-1 rounded-md border border-slate/20 text-[11px] font-medium text-slate">
          Deny
        </span>
        <span className="px-2.5 py-1 rounded-md bg-ink text-[11px] font-medium text-cream">
          Approve
        </span>
      </div>
    </div>
  );
}
