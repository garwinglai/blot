"use client";

import { InformationCircleIcon } from "@heroicons/react/24/outline";
import { formatCurrency, formatNumber } from "../shared";

export default function PerformanceMetrics({ campaign }) {
  const { insights } = campaign;
  const roas = insights?.purchaseRoas;
  const roasColor = roas >= 2 ? "text-emerald-600" : roas >= 1 ? "text-amber-600" : roas ? "text-red-500" : "text-slate";

  return (
    <section>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-medium text-ink">Key Metrics</h2>
        <MetricsTooltip />
      </div>
      
      <div className="grid grid-cols-4 gap-4">
        <div className="rounded-xl p-4 bg-gradient-to-br from-plum/10 to-grape/5 border border-plum/20">
          <p className="text-xs text-plum/70 mb-2">ROAS</p>
          <p className={`text-2xl font-semibold ${roasColor}`}>{roas ? `${roas.toFixed(2)}x` : "—"}</p>
        </div>
        
        <div className="rounded-xl p-4 border border-slate/10 bg-white/50">
          <p className="text-xs text-slate mb-2">Spend</p>
          <p className="text-2xl font-semibold text-ink">{formatCurrency(insights?.spend)}</p>
        </div>
        
        <div className="rounded-xl p-4 border border-slate/10 bg-white/50">
          <p className="text-xs text-slate mb-2">Results</p>
          <p className="text-2xl font-semibold text-ink">{formatNumber(insights?.conversions)}</p>
        </div>
        
        <div className="rounded-xl p-4 border border-slate/10 bg-white/50">
          <p className="text-xs text-slate mb-2">Cost/Result</p>
          <p className="text-2xl font-semibold text-ink">{formatCurrency(insights?.costPerResult)}</p>
        </div>
      </div>
    </section>
  );
}

function MetricsTooltip() {
  return (
    <div className="group relative">
      <InformationCircleIcon className="w-4 h-4 text-slate/40 hover:text-slate/60" />
      <div className="absolute right-0 top-full mt-2 z-20 hidden group-hover:block">
        <div className="bg-ink text-white text-xs p-3 rounded-lg shadow-lg w-56">
          <p className="font-medium mb-2">What these mean</p>
          <ul className="space-y-1.5">
            <li><span className="text-white/70">ROAS:</span> Revenue per $1 spent</li>
            <li><span className="text-white/70">Spend:</span> Total amount spent</li>
            <li><span className="text-white/70">Results:</span> Conversions achieved</li>
            <li><span className="text-white/70">Cost/Result:</span> Cost per conversion</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
