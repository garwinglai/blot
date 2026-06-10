import Image from "next/image";
import { ArrowRightIcon } from "@heroicons/react/24/outline";

// Square image cell: real image once `src` is set, labeled placeholder until.
function Cell({ src, label, tone = "neutral" }) {
  const toneClass =
    tone === "source" ? "bg-slate/[0.06]" : "bg-gradient-to-br from-apricot/15 to-grape/15";
  return (
    <div className="relative aspect-square w-full overflow-hidden rounded-lg border border-slate/15">
      {src ? (
        <Image src={src} alt={label} fill className="object-cover" />
      ) : (
        <div className={`absolute inset-0 flex items-center justify-center p-2 ${toneClass}`}>
          <span className="text-center text-[10px] uppercase tracking-[0.14em] text-slate/60 leading-tight">
            {label}
          </span>
        </div>
      )}
    </div>
  );
}

// Before → after pair (background removal, product placement).
function Pair({ beforeLabel, afterLabel, beforeSrc, afterSrc, title }) {
  return (
    <div>
      <p className="mb-2 text-xs font-medium text-ink">{title}</p>
      <div className="flex items-center gap-2">
        <Cell src={beforeSrc} label={beforeLabel} tone="source" />
        <ArrowRightIcon className="w-4 h-4 shrink-0 text-slate/40" />
        <Cell src={afterSrc} label={afterLabel} />
      </div>
    </div>
  );
}

// Step 3 centerpiece: your references (competitor ad + IG photo) become
// on-brand generated ads, plus background removal and product placement.
export default function ImageGenGrid() {
  return (
    <div className="rounded-2xl border border-slate/15 bg-paper shadow-xl shadow-ink/5 p-5 md:p-7">
      {/* References → generated ads */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="grid grid-rows-2 gap-3">
          <Cell label="Competitor ad" tone="source" />
          <Cell label="Your IG photo" tone="source" />
        </div>
        <Cell label="Generated ad 1" />
        <Cell label="Generated ad 2" />
        <Cell label="Generated ad 3" />
      </div>

      {/* Edits: background removal + product placement */}
      <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2">
        <Pair title="Remove the background" beforeLabel="Original" afterLabel="Cut out" />
        <Pair title="Place it in a scene" beforeLabel="Product" afterLabel="In scene" />
      </div>
    </div>
  );
}
