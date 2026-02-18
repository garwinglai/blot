"use client";

import { useState } from "react";
import { PencilSquareIcon } from "@heroicons/react/24/outline";
import { getTemplateById, getTemplatesByAspect, getLayoutDisplayName } from "@/lib/layout/resolveTemplate";
import LayoutWireframe from "@/components/features/chat/ChatInput/mentions/LayoutWireframe";
import AssetThumbnail from "./AssetThumbnail";
import DetailRow from "./DetailRow";
import PromptRow from "./PromptRow";
import LayoutPickerPopup from "./LayoutPickerPopup";
import { DIMENSION_OPTIONS, OBJECTIVE_LABELS } from "./constants";

function CopyInput({ label, value, onChange, placeholder }) {
  return (
    <div className="flex gap-2 min-w-0 items-center">
      <span className="text-ink/80 font-medium text-[11px] flex-shrink-0 w-12">{label}</span>
      <input
        type="text"
        value={value ?? ""}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        className="flex-1 min-w-0 rounded border border-silver/50 bg-paper px-2 py-1 text-xs text-ink placeholder:text-slate/70 focus:border-plum focus:outline-none focus:ring-1 focus:ring-plum/30"
      />
    </div>
  );
}

export default function ImageRequestDetailsList({
  ir,
  promptExpanded,
  onPromptToggle,
  selectedDimensions,
  onDimensionsChange,
  selectedLayoutId,
  onLayoutChange,
  copy: copyProp,
  onCopyChange,
  isEditMode = false,
}) {
  const [layoutPickerOpen, setLayoutPickerOpen] = useState(false);
  const copy = copyProp ?? ir.copy ?? {};
  const dimensions = selectedDimensions ?? ir.dimensions ?? "1:1";
  const layoutTemplates = getTemplatesByAspect(dimensions) || [];
  const currentLayoutId = selectedLayoutId ?? ir.layout_id ?? "auto_layout";
  const layoutTemplate =
    currentLayoutId && currentLayoutId !== "auto_layout" ? getTemplateById(currentLayoutId) : null;

  const assetsWithUrl = ir.assets?.filter((a) => a?.url) ?? [];
  const hasImages = assetsWithUrl.length > 0;
  const hasLayout = !!layoutTemplate;

  return (
    <div className="space-y-2">
      <PromptRow value={ir.prompt || ir.hook || "—"} expanded={promptExpanded} onToggle={onPromptToggle} />
      <CopyInput
        label="Headline"
        value={copy.headline}
        onChange={(v) => onCopyChange?.("headline", v)}
        placeholder="Your headline"
      />
      <div className="flex items-center gap-2">
        <span className="text-ink/80 font-medium text-[11px] flex-shrink-0 w-12">Ratio</span>
        <div className="flex gap-1">
          {DIMENSION_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onDimensionsChange(opt.value)}
              className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition-colors ${
                dimensions === opt.value ? "bg-ink text-paper" : "bg-ink/10 text-ink/70 hover:bg-ink/20"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
      <CopyInput
        label="Subhead"
        value={copy.subhead}
        onChange={(v) => onCopyChange?.("subhead", v)}
        placeholder="Your subhead"
      />
      <CopyInput
        label="CTA"
        value={copy.cta}
        onChange={(v) => onCopyChange?.("cta", v)}
        placeholder="Learn More"
      />
      {!isEditMode && <DetailRow label="Objective">{OBJECTIVE_LABELS[ir.objective] || ir.objective || "—"}</DetailRow>}

      <div className="pt-2 border-t border-ink/10 grid grid-cols-2 gap-2">
        <div>
          <p className="text-ink/80 font-medium text-[11px] mb-1">Images</p>
          {hasImages ? (
            <div className="flex flex-wrap gap-1">
              {assetsWithUrl.map((asset, i) => (
                <AssetThumbnail key={i} url={asset.url} role={asset.role} />
              ))}
            </div>
          ) : (
            <div className="w-16 h-16 rounded border border-dashed border-ink/20 bg-slate/5 flex items-center justify-center">
              <span className="text-[9px] text-slate">—</span>
            </div>
          )}
        </div>
        <div>
          <p className="text-ink/80 font-medium text-[11px] mb-1">Layout</p>
          <div
            className="relative w-16 h-16 rounded border border-ink/15 overflow-hidden group"
            title={hasLayout ? getLayoutDisplayName(layoutTemplate) : "Auto"}
          >
            {hasLayout ? (
              <LayoutWireframe
                slots={layoutTemplate.slots}
                aspectRatio={layoutTemplate.aspectRatio}
                className="w-full h-full"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-slate/5">
                <span className="text-[9px] text-slate">Auto</span>
              </div>
            )}
            <button
              type="button"
              onClick={() => setLayoutPickerOpen(true)}
              className="absolute top-0.5 right-0.5 p-1 rounded bg-paper/95 shadow-md border border-slate/30 text-plum opacity-0 group-hover:opacity-100 transition-opacity hover:bg-plum/10 hover:text-plum"
              aria-label="Change layout"
            >
              <PencilSquareIcon className="w-3.5 h-3.5" />
            </button>
          </div>
          <LayoutPickerPopup
            isOpen={layoutPickerOpen}
            onClose={() => setLayoutPickerOpen(false)}
            dimensions={dimensions}
            onSelect={(id) => {
              onLayoutChange?.(id);
              setLayoutPickerOpen(false);
            }}
          />
        </div>
      </div>
    </div>
  );
}
