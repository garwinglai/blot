"use client";

import { AWARENESS_LEVELS, CREATIVE_ARCHETYPES } from "@/playbooks/creativePlaybooks";
import CreativeBatchWireframe from "./CreativeBatchWireframe";

function CreativeList({ label, items }) {
  if (!items?.length) return null;
  return (
    <div className="space-y-0.5">
      <p className="font-medium text-slate/80 text-[11px] uppercase tracking-wide">{label}</p>
      <ul className="space-y-0.5 text-ink text-[11px]">
        {items.map((t, i) => (
          <li key={i} className="border-l-2 border-grape/30 pl-2">{typeof t === "string" ? t : t?.text ?? t}</li>
        ))}
      </ul>
    </div>
  );
}

export default function CreativeBatchSummary({ summary, reason }) {
  if (!summary || typeof summary !== "object") {
    return <p className="text-slate">Review creative batch</p>;
  }

  const meaningfulReason = reason && !reason.includes("Creative batch ready for review");
  const awarenessLabel = summary.awareness_level
    ? (AWARENESS_LEVELS[summary.awareness_level]?.label || summary.awareness_level)
    : null;
  const creativeLabels = (summary.creative_types || [])
    .map((k) => CREATIVE_ARCHETYPES[k]?.label || k)
    .filter(Boolean);

  return (
    <>
      <div className="flex items-center gap-2 flex-wrap">
        <p className="font-medium text-ink">Creative batch</p>
        {summary.angle_name && (
          <span className="text-slate/70 text-[10px] px-1.5 py-0.5 rounded bg-slate/20">{summary.angle_name}</span>
        )}
        {awarenessLabel && (
          <span className="text-slate/70 text-[10px] px-1.5 py-0.5 rounded bg-slate/20">{awarenessLabel}</span>
        )}
        {creativeLabels.length > 0 && (
          <span className="text-slate/70 text-[10px] px-1.5 py-0.5 rounded bg-slate/20">{creativeLabels.join(", ")}</span>
        )}
      </div>

      {meaningfulReason && (
        <p className="text-sm text-slate/80 leading-relaxed">{meaningfulReason}</p>
      )}

      <div className="flex gap-2">
        <div className="flex-1 min-w-0 space-y-2">
          <div className="rounded-md bg-grape/10 px-2.5 py-2 border border-grape/20">
            <p className="font-medium text-grape/90 text-[10px] uppercase tracking-wide mb-1">Group 1 — Ad display</p>
            <p className="text-[10px] text-slate/70 mb-1">Meta native (above/below image)</p>
            <CreativeList label="Primary text" items={summary.primary_text} />
            <CreativeList label="Headlines" items={summary.headlines} />
            <CreativeList label="CTAs (Meta button)" items={summary.ctas} />
            <p className="text-[9px] text-slate/60 mt-1 italic">CTA: Meta button only — never on image</p>
          </div>
          <div className="rounded-md bg-plum/10 px-2.5 py-2 border border-plum/20">
            <p className="font-medium text-plum/90 text-[10px] uppercase tracking-wide mb-1">Group 2 — On image</p>
            <p className="text-[10px] text-slate/70 mb-1">Recommended for image overlay</p>
            <CreativeList label="Hooks" items={summary.hooks} />
            <CreativeList label="Headlines" items={summary.headlines} />
            <p className="text-[9px] text-slate/60 mt-1 italic">Short hooks (≤7 words), headlines ≤40 chars</p>
          </div>
          {summary.persona_inferred && (
            <p className="text-slate/80 text-[11px] italic">Persona: {summary.persona_inferred}</p>
          )}
          {summary.creative_direction_notes && (
            <p className="text-slate/80 text-[11px]">Direction: {summary.creative_direction_notes}</p>
          )}
          {summary.brand_tone_score != null && (
            <p className="text-slate/60 text-[10px]">Brand alignment: {Math.round(summary.brand_tone_score * 100)}%</p>
          )}
        </div>
        <div className="w-24 shrink-0">
          <CreativeBatchWireframe className="h-full min-h-[120px]" />
        </div>
      </div>
    </>
  );
}
