"use client";

const VERDICT_LABELS = {
  green: "Projected profitable",
  amber: "Break-even is tight",
  red: "Projected below break-even",
};
const VERDICT_COLORS = {
  green: "text-emerald-600 bg-emerald-50",
  amber: "text-amber-600 bg-amber-50",
  red: "text-red-600 bg-red-50",
};

export default function PlanFooter({ approving, approveResult, pushResult, canApprove, canPush, onApprove, onPush, verdict }) {
  if (approving) {
    return (
      <FooterShell>
        <div className="text-center">
          <div className="inline-flex items-center gap-2 text-sm text-slate">
            <div className="w-4 h-4 border-2 border-slate/30 border-t-ink rounded-full animate-spin" />
            Generating ad creatives... this takes 15-30 seconds
          </div>
        </div>
      </FooterShell>
    );
  }

  if (approveResult?.rendered_ads?.ads?.length > 0) {
    return (
      <FooterShell>
        <div className="space-y-3">
          <p className="text-sm font-medium text-ink">{approveResult.rendered_ads.totalPassed} ad variations generated</p>
          <div className="grid grid-cols-3 gap-2">
            {approveResult.rendered_ads.ads.slice(0, 6).map((ad) => (
              <a key={ad.id} href={ad.imageUrl} target="_blank" rel="noopener noreferrer"
                className="block aspect-square rounded-lg overflow-hidden border border-slate/10 hover:border-slate/30 transition-colors">
                <img src={ad.imageUrl} alt={ad.hookText?.slice(0, 40)} className="w-full h-full object-cover" />
              </a>
            ))}
          </div>
          {approveResult.rendered_ads.warnings?.length > 0 && (
            <p className="text-xs text-amber-600">{approveResult.rendered_ads.warnings.length} warnings</p>
          )}
        </div>
      </FooterShell>
    );
  }

  if (approveResult?.error) {
    return (
      <FooterShell>
        <p className="text-sm text-red-600">Error: {approveResult.error}</p>
      </FooterShell>
    );
  }

  if (pushResult?.blocked && pushResult.blockers?.length > 0) {
    return (
      <div className="flex-shrink-0 border-t border-apricot/20 bg-apricot/3 px-6 py-4">
        <div className="max-w-2xl mx-auto space-y-3">
          {pushResult.blockers.map((b, i) => (
            <div key={i} className="space-y-1.5">
              <p className="text-sm font-medium text-ink">{b.title}</p>
              <p className="text-[13px] text-ink/70">{b.reason}</p>
              {b.steps?.length > 0 && (
                <ol className="list-decimal list-inside space-y-0.5 text-[12px] text-ink/60">
                  {b.steps.map((s, j) => <li key={j}>{s}</li>)}
                </ol>
              )}
            </div>
          ))}
          <button type="button" onClick={onPush} className="px-4 py-2 text-sm font-medium rounded-lg border border-plum/30 text-plum hover:bg-plum/5 transition-colors">
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (pushResult?.error) {
    return (
      <FooterShell className="flex items-center justify-between">
        <p className="text-sm text-red-600">{pushResult.error}</p>
        <button type="button" onClick={onPush} className="px-4 py-2 text-sm font-medium rounded-lg border border-plum/30 text-plum hover:bg-plum/5 transition-colors">
          Try again
        </button>
      </FooterShell>
    );
  }

  if ((canApprove || canPush) && !approveResult?.rendered_ads) {
    return (
      <div className="flex-shrink-0 border-t border-slate/12 bg-paper/80 backdrop-blur-sm px-6 py-4 shadow-[0_-2px_8px_rgba(0,0,0,0.04)]">
        <div className="max-w-2xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            {canApprove && (
              <p className="text-sm text-slate/70">Once approved, we'll move onto creatives and hooks.</p>
            )}
            {verdict && VERDICT_LABELS[verdict] && (
              <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${VERDICT_COLORS[verdict]}`}>
                {VERDICT_LABELS[verdict]}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 ml-auto">
            {canApprove && (
              <button type="button" onClick={onApprove} className="px-5 py-2.5 text-sm font-medium rounded-lg bg-ink text-paper hover:bg-ink/80 transition-colors">
                Approve Plan
              </button>
            )}
            {canPush && (
              <button type="button" onClick={onPush} className="px-5 py-2.5 text-sm font-medium rounded-lg bg-plum text-paper hover:bg-plum/90 transition-colors">
                Push to Meta
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return null;
}

function FooterShell({ children, className = "" }) {
  return (
    <div className="flex-shrink-0 border-t border-slate/8 px-6 py-4">
      <div className={`max-w-2xl mx-auto ${className}`}>{children}</div>
    </div>
  );
}
