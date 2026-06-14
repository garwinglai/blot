"use client";

import { ViewfinderCircleIcon, CheckIcon, XMarkIcon, MagnifyingGlassMinusIcon, MagnifyingGlassPlusIcon } from "@heroicons/react/24/outline";

function Tool({ onClick, disabled, icon: Icon, label }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex items-center gap-1.5 px-2.5 py-1.5 text-[13px] font-medium rounded-md text-slate hover:text-ink hover:bg-paper transition-colors disabled:opacity-50"
    >
      <Icon className="w-4 h-4" />
      {label}
    </button>
  );
}

/**
 * Editing tools for the Canvas studio. Deterministic, non-AI tools (crop + text
 * today; shapes next). Crop is an exclusive mode (its own Apply / Cancel). Text
 * adds overlay layers that flatten into the image via Apply, or get discarded
 * via Clear.
 */
function IconTool({ onClick, disabled, title, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      className="flex items-center justify-center w-8 h-8 rounded-md text-slate hover:text-ink hover:bg-paper transition-colors disabled:opacity-50"
    >
      {children}
    </button>
  );
}

export default function CanvasToolbar({ mode, busy, disabled, hasOverlays, onZoomIn, onZoomOut, canZoomIn, canZoomOut, onCrop, onAddText, onAddShape, onApplyCrop, onCancelCrop, onApplyOverlays, onClearOverlays }) {
  const toolsDisabled = busy || disabled;
  if (mode === "crop") {
    return (
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onApplyCrop}
          disabled={busy}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-[13px] font-medium rounded-md bg-plum text-cream hover:bg-plum/90 transition-colors disabled:opacity-50"
        >
          <CheckIcon className="w-4 h-4" />
          Apply crop
        </button>
        <button
          type="button"
          onClick={onCancelCrop}
          disabled={busy}
          className="flex items-center gap-1 px-2 py-1.5 text-[12px] text-slate hover:text-ink transition-colors disabled:opacity-50"
        >
          <XMarkIcon className="w-3.5 h-3.5" />
          Cancel
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 shrink-0">
      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={onZoomOut}
          disabled={toolsDisabled || !canZoomOut}
          title="Zoom out"
          aria-label="Zoom out"
          className="flex items-center justify-center w-8 h-8 rounded-md text-slate hover:text-ink hover:bg-paper transition-colors disabled:opacity-50"
        >
          <MagnifyingGlassMinusIcon className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onZoomIn}
          disabled={toolsDisabled || !canZoomIn}
          title="Zoom in"
          aria-label="Zoom in"
          className="flex items-center justify-center w-8 h-8 rounded-md text-slate hover:text-ink hover:bg-paper transition-colors disabled:opacity-50"
        >
          <MagnifyingGlassPlusIcon className="w-4 h-4" />
        </button>
      </div>
      <div className="flex items-center gap-1 p-0.5 bg-slate/10 rounded-lg">
        <Tool onClick={onCrop} disabled={toolsDisabled} icon={ViewfinderCircleIcon} label="Crop" />
        <Tool onClick={onAddText} disabled={toolsDisabled} icon={TextIcon} label="Text" />
        <IconTool onClick={() => onAddShape("rect")} disabled={toolsDisabled} title="Rectangle">
          <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={1.8}>
            <rect x="4" y="6" width="16" height="12" rx="1.5" />
          </svg>
        </IconTool>
        <IconTool onClick={() => onAddShape("ellipse")} disabled={toolsDisabled} title="Ellipse">
          <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={1.8}>
            <ellipse cx="12" cy="12" rx="8" ry="6" />
          </svg>
        </IconTool>
      </div>
      {hasOverlays && (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onApplyOverlays}
            disabled={busy}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-[13px] font-medium rounded-md bg-plum text-cream hover:bg-plum/90 transition-colors disabled:opacity-50"
          >
            <CheckIcon className="w-4 h-4" />
            Apply
          </button>
          <button
            type="button"
            onClick={onClearOverlays}
            disabled={busy}
            className="flex items-center gap-1 px-2 py-1.5 text-[12px] text-slate hover:text-ink transition-colors disabled:opacity-50"
          >
            <XMarkIcon className="w-3.5 h-3.5" />
            Clear
          </button>
        </div>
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
