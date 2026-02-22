"use client";

/**
 * Live feed preview: headline, copy, CTA from selected indices.
 * Updates in real time as user selects Primary text, Headlines, CTA.
 */
export default function CreativeBatchFeedPreview({ summary, selections = {} }) {
  if (!summary || typeof summary !== "object") return null;

  const headlines = summary.headlines || [];
  const primaryText = summary.primary_text || [];
  const ctas = summary.ctas || [];

  const headlineIdx = Math.max(0, Math.min(selections.headlineIndex ?? 0, headlines.length - 1));
  const primaryIdx = Math.max(0, Math.min(selections.primaryIndex ?? 0, primaryText.length - 1));
  const ctaIdx = Math.max(0, Math.min(selections.ctaIndex ?? 0, ctas.length - 1));

  const headline = headlines[headlineIdx];
  const copy = primaryText[primaryIdx];
  const cta = ctas[ctaIdx];

  const headlineText = typeof headline === "string" ? headline : headline?.text ?? "—";
  const copyText = typeof copy === "string" ? copy : copy?.text ?? "";
  const ctaText = typeof cta === "string" ? cta : cta?.text ?? "";
  const lines = copyText ? copyText.slice(0, 120) + (copyText.length > 120 ? "…" : "") : null;

  return (
    <div className="rounded-md border border-slate/25 bg-paper px-2.5 py-2 text-[10px] shrink-0">
      <p className="font-medium text-slate/70 uppercase tracking-wide mb-1.5">Feed preview</p>
      <div className="rounded border border-slate/20 overflow-hidden bg-white w-[180px]">
        <div className="aspect-[4/5] bg-slate/10 flex items-center justify-center text-slate/50 text-[9px]">
          Image
        </div>
        <div className="px-2 py-1.5 space-y-0.5">
          <p className="font-medium text-ink truncate" title={headlineText}>{headlineText}</p>
          {lines && <p className="text-slate/80 line-clamp-2">{lines}</p>}
          {ctaText && (
            <p className="text-[9px] text-plum font-medium pt-0.5">{ctaText}</p>
          )}
        </div>
      </div>
    </div>
  );
}
