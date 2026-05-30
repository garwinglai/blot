// Daily-monitoring strip: 7 columns of bars at varying heights, suggesting a daily metric trend
export default function MonitoringVisual() {
  const heights = [40, 55, 35, 70, 50, 80, 65];

  return (
    <div className="mt-8 flex justify-center -mb-4 overflow-visible">
      <div className="w-64 border border-slate/20 rounded-xl group-hover:border-ink/30 transition-colors p-4">
        <div className="flex items-end justify-between gap-2 h-20">
          {heights.map((h, i) => (
            <div
              key={i}
              className="flex-1 bg-slate/15 group-hover:bg-coal/25 transition-colors rounded-t-sm"
              style={{ height: `${h}%` }}
            />
          ))}
        </div>
        <div className="mt-2 h-px bg-slate/20 group-hover:bg-coal/30 transition-colors" />
      </div>
    </div>
  );
}
