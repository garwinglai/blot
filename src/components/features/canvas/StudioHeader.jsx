"use client";

import { ArrowUturnLeftIcon, ArrowUturnRightIcon, PaintBrushIcon, ViewfinderCircleIcon } from "@heroicons/react/24/outline";
import Tooltip from "@/components/ui/Tooltip";

function IconTool({ onClick, disabled, label, children }) {
  return (
    <Tooltip label={label}>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        className="flex items-center justify-center w-8 h-8 rounded-md text-slate hover:text-ink hover:bg-slate/10 transition-colors disabled:opacity-35 disabled:hover:bg-transparent"
      >
        {children}
      </button>
    </Tooltip>
  );
}

function ModeTool({ active, onClick, disabled, icon: Icon, label, activeLabel = "Done" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={`flex items-center gap-1.5 px-2.5 h-8 text-[13px] font-medium rounded-md transition-colors disabled:opacity-35 ${
        active ? "bg-plum/12 text-plum" : "text-slate hover:text-ink hover:bg-slate/10"
      }`}
    >
      <Icon className="w-4 h-4" />
      {active ? activeLabel : label}
    </button>
  );
}

/**
 * One row: what this is, the hands-on tools (undo, brush, crop), the quiet
 * menu, and the one action that finishes the job. pr-9 keeps it clear of the
 * modal's own close button.
 */
export default function StudioHeader({ title, subtitle, tools, menu, primary }) {
  const { mode, disabled, canUndo, canRedo, onUndo, onRedo, onBrush, onCrop } = tools;
  return (
    <div className="shrink-0 flex items-center gap-1.5 pl-4 pr-12 py-2.5 border-b border-slate/15">
      <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
      {subtitle && <span className="hidden sm:inline text-[12px] text-slate ml-1.5 tabular-nums">{subtitle}</span>}
      <span className="flex-1" />
      <IconTool label="Undo" onClick={onUndo} disabled={!canUndo}><ArrowUturnLeftIcon className="w-4 h-4" /></IconTool>
      <IconTool label="Redo" onClick={onRedo} disabled={!canRedo}><ArrowUturnRightIcon className="w-4 h-4" /></IconTool>
      <ModeTool active={mode === "brush"} onClick={onBrush} disabled={disabled} icon={PaintBrushIcon} label="Brush" />
      <ModeTool active={mode === "crop"} onClick={onCrop} disabled={disabled} icon={ViewfinderCircleIcon} label="Crop" />
      {menu}
      {primary && (
        <button
          type="button"
          onClick={primary.onClick}
          disabled={primary.disabled}
          className="ml-1.5 shrink-0 h-8 px-3 text-[13px] font-medium rounded-md bg-plum text-on-plum hover:bg-plum/90 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
        >
          {primary.label}
        </button>
      )}
    </div>
  );
}
