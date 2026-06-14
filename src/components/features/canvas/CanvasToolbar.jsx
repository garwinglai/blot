"use client";

import { ViewfinderCircleIcon, MagnifyingGlassMinusIcon, MagnifyingGlassPlusIcon, ArrowUturnLeftIcon, ArrowUturnRightIcon } from "@heroicons/react/24/outline";
import Tooltip from "@/components/ui/Tooltip";
import ShapesMenu from "./ShapesMenu";

function Tool({ onClick, disabled, icon: Icon, label, active }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex items-center gap-1.5 px-2.5 py-1.5 text-[13px] font-medium rounded-md transition-colors disabled:opacity-50 ${
        active ? "bg-paper text-ink shadow-sm" : "text-slate hover:text-ink hover:bg-paper"
      }`}
    >
      <Icon className="w-4 h-4" />
      {label}
    </button>
  );
}

function IconTool({ onClick, disabled, title, children }) {
  return (
    <Tooltip label={title}>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={title}
        className="flex items-center justify-center w-8 h-8 rounded-md text-slate hover:text-ink hover:bg-paper transition-colors disabled:opacity-50"
      >
        {children}
      </button>
    </Tooltip>
  );
}

/**
 * Editing tools for the Canvas studio. Deterministic, non-AI tools — crop, text,
 * shapes. Crop is a non-destructive toggle: click to start framing, click again
 * (or Enter) to apply, Esc to cancel. Text/shapes add live, editable layers.
 */
export default function CanvasToolbar({ mode, busy, disabled, onZoomIn, onZoomOut, canZoomIn, canZoomOut, onUndo, onRedo, canUndo, canRedo, onCrop, onAddText, onAddShape }) {
  const toolsDisabled = busy || disabled;
  const cropMode = mode === "crop";
  const otherDisabled = toolsDisabled || cropMode; // tools other than crop pause while framing

  return (
    <div className="flex items-center gap-2 shrink-0">
      <div className="flex items-center gap-0.5 shrink-0">
        <IconTool onClick={onUndo} disabled={otherDisabled || !canUndo} title="Undo">
          <ArrowUturnLeftIcon className="w-4 h-4" />
        </IconTool>
        <IconTool onClick={onRedo} disabled={otherDisabled || !canRedo} title="Redo">
          <ArrowUturnRightIcon className="w-4 h-4" />
        </IconTool>
      </div>
      <div className="flex items-center gap-0.5 shrink-0">
        <Tooltip label="Zoom out">
          <button
            type="button"
            onClick={onZoomOut}
            disabled={toolsDisabled || !canZoomOut}
            aria-label="Zoom out"
            className="flex items-center justify-center w-8 h-8 rounded-md text-slate hover:text-ink hover:bg-paper transition-colors disabled:opacity-50"
          >
            <MagnifyingGlassMinusIcon className="w-4 h-4" />
          </button>
        </Tooltip>
        <Tooltip label="Zoom in">
          <button
            type="button"
            onClick={onZoomIn}
            disabled={toolsDisabled || !canZoomIn}
            aria-label="Zoom in"
            className="flex items-center justify-center w-8 h-8 rounded-md text-slate hover:text-ink hover:bg-paper transition-colors disabled:opacity-50"
          >
            <MagnifyingGlassPlusIcon className="w-4 h-4" />
          </button>
        </Tooltip>
      </div>
      <div className="flex items-center gap-1 p-0.5 bg-slate/10 rounded-lg">
        <Tool onClick={onCrop} disabled={toolsDisabled} icon={ViewfinderCircleIcon} label="Crop" active={cropMode} />
        <Tool onClick={onAddText} disabled={otherDisabled} icon={TextIcon} label="Text" />
        <ShapesMenu disabled={otherDisabled} onAddShape={onAddShape} />
      </div>
      {cropMode && (
        <span className="text-[11px] text-slate/60 shrink-0">Enter to apply · Esc to cancel</span>
      )}
    </div>
  );
}

// Simple "T" glyph — heroicons has no text-tool icon, and a letter reads clearer
// than a document/pencil here.
function TextIcon({ className }) {
  return (
    <span className={`${className} inline-flex items-center justify-center font-semibold leading-none`} aria-hidden="true">
      T
    </span>
  );
}
