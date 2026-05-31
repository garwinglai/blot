// Mini campaign plan: header, two metric rows, a recommendation/action row.
export default function RunVisual() {
  return (
    <div className="w-[200px] border border-slate/20 rounded-lg p-3 group-hover:border-ink/30 transition-colors">
      <div className="flex items-center justify-between mb-3">
        <div className="h-2 w-20 rounded-full bg-slate/25" />
        <div className="h-4 w-12 rounded-full border border-slate/20" />
      </div>

      <div className="space-y-2 mb-3">
        {[0, 1].map((i) => (
          <div key={i} className="flex items-center justify-between">
            <div className="h-1.5 w-16 rounded-full bg-slate/15" />
            <div className="h-1.5 w-8 rounded-full bg-slate/15" />
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2 border border-slate/20 rounded-md px-2 py-1.5 group-hover:border-ink/30 transition-colors">
        <div className="w-1.5 h-1.5 rounded-full bg-grape/60 shrink-0" />
        <div className="h-1.5 flex-1 rounded-full bg-slate/20" />
      </div>
    </div>
  );
}
