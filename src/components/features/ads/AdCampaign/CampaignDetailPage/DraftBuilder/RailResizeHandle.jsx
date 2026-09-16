/**
 * The divider between the campaign structure rail and the pane beside it, and the handle
 * that drags it. Shared by the draft builder and the live Setup tab, which share the
 * rail's width too.
 *
 * ⚠️ THE GRIP IS WHAT SAYS IT MOVES. A 1px line reads as a border, and nobody tries to
 * drag a border. The grip sits at mid-height on the line and lights plum on hover with
 * the line itself, so the whole hit area answers as one control.
 */
export default function RailResizeHandle({ onPointerDown }) {
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize campaign structure"
      title="Drag to resize"
      onPointerDown={onPointerDown}
      className="group/resize relative shrink-0 w-3 cursor-col-resize flex justify-center touch-none select-none"
    >
      <div className="w-px bg-slate/15 transition-colors group-hover/resize:bg-plum/40" />
      <span
        aria-hidden="true"
        className="absolute left-1/2 top-1/2 flex h-8 w-3 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-silver bg-paper text-slate transition-colors group-hover/resize:border-plum/40 group-hover/resize:text-plum"
      >
        <svg viewBox="0 0 5 12" className="h-3 w-[5px]" fill="currentColor">
          <circle cx="1" cy="1.5" r="1" /><circle cx="4" cy="1.5" r="1" />
          <circle cx="1" cy="6" r="1" /><circle cx="4" cy="6" r="1" />
          <circle cx="1" cy="10.5" r="1" /><circle cx="4" cy="10.5" r="1" />
        </svg>
      </span>
    </div>
  );
}
