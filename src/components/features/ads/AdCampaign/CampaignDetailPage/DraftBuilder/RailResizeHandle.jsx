/**
 * The divider between the campaign structure rail and the pane beside it, and the handle
 * that drags it. Shared by the draft builder and the live Setup tab, which share the
 * rail's width too.
 *
 * ⚠️ THE GRIP IS WHAT SAYS IT MOVES, so it stays — a 1px line reads as a border and
 * nobody tries to drag a border. What went is the costume it was wearing: a bordered
 * pill on its own background, carrying six dots. That is a physical grip drawn onto a
 * surface made of hairlines and quiet rows, and it was the loudest thing on the divider
 * it was meant to serve.
 *
 * What is left is the line, thickened at mid-height: one bar in `silver`, the token for
 * a control track, which is exactly what this is. It grows and goes plum on hover with
 * the line itself, so the whole hit area still answers as one control.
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
      <div className="w-px bg-hairline transition-colors group-hover/resize:bg-plum/40" />
      <span
        aria-hidden="true"
        data-rail-grip
        className="pointer-events-none absolute left-1/2 top-1/2 h-7 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-silver transition-[height,background-color] duration-150 group-hover/resize:h-12 group-hover/resize:bg-plum/70"
      />
    </div>
  );
}
