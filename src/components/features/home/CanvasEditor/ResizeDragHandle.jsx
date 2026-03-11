"use client";

export default function ResizeDragHandle({ onMouseDown }) {
  return (
    <div
      className="shrink-0 w-1.5 flex items-center justify-center cursor-col-resize group"
      onMouseDown={onMouseDown}
    >
      <div className="w-1 h-8 rounded-full bg-slate/20 group-hover:bg-slate/40 transition-colors flex flex-col items-center justify-center gap-0.5">
        <span className="w-0.5 h-0.5 rounded-full bg-slate/50" />
        <span className="w-0.5 h-0.5 rounded-full bg-slate/50" />
        <span className="w-0.5 h-0.5 rounded-full bg-slate/50" />
      </div>
    </div>
  );
}
