"use client";

/**
 * Wireframe showing where hooks, headlines, CTA appear in a Meta ad.
 * Left zones = ad display (Meta native). Right = on-image recommendations.
 */
export default function CreativeBatchWireframe({ className = "" }) {
  return (
    <div className={`flex flex-col rounded-md border border-slate/25 bg-paper/60 overflow-hidden ${className}`}>
      {/* Ad display (Meta native) — primary text with hook */}
      <div className="px-2 py-1.5 border-b border-slate/20 bg-grape/10">
        <span className="text-[9px] font-medium text-grape/90 uppercase tracking-wider">Ad display</span>
        <div className="mt-0.5 space-y-0.5">
          <div className="flex items-center gap-1">
            <span className="text-[8px] text-plum/80 w-10 shrink-0">Hook</span>
            <div className="h-3 w-full rounded border border-dashed border-plum/40 bg-plum/10" />
          </div>
          <div className="flex items-center gap-1">
            <span className="text-[8px] text-slate/70 w-10 shrink-0">Primary</span>
            <div className="h-4 w-full rounded border border-dashed border-slate/30 bg-slate/10" />
          </div>
        </div>
      </div>

      {/* Image area with on-image overlay zones */}
      <div className="relative flex-1 min-h-[48px] flex flex-col">
        <span className="absolute top-0.5 right-1 text-[8px] text-slate/60">On image</span>
        <div className="flex-1 grid grid-cols-2 gap-0.5 p-1 bg-slate/5">
          <div className="rounded border border-dashed border-plum/30 bg-plum/10 flex items-center justify-center">
            <span className="text-[7px] text-plum/70">Hook</span>
          </div>
          <div className="rounded border border-dashed border-slate/35 bg-slate/15 flex items-center justify-center">
            <span className="text-[7px] text-slate/70">Headline</span>
          </div>
        </div>
      </div>

      {/* Link preview — headline + CTA */}
      <div className="px-2 py-1.5 border-t border-slate/20 bg-slate/5">
        <div className="flex items-center gap-1 mb-0.5">
          <span className="text-[8px] text-slate/70 w-10 shrink-0">Headline</span>
          <div className="h-3 flex-1 rounded border border-dashed border-slate/30" />
        </div>
        <div className="flex items-center gap-1">
          <span className="text-[8px] text-grape/80 w-10 shrink-0">CTA</span>
          <div className="h-4 w-16 rounded border border-grape/40 bg-grape/15 flex items-center justify-center">
            <span className="text-[7px] font-medium text-grape/90">Button</span>
          </div>
        </div>
      </div>
    </div>
  );
}
