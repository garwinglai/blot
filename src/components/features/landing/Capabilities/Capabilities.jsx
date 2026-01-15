import Image from "next/image";
import { CAPABILITIES, INTEGRATIONS } from "@/content";

/**
 * Minimalistic visual for Brand Intelligence tile
 * Simplified: pill shape → flowing arrow → circles
 * No text, no icons - just shapes
 */
function BrandVisual() {
  return (
    <div className="mt-8 flex justify-center overflow-visible">
      <div className="relative flex flex-col items-center gap-4">
        {/* URL as simple pill shape */}
        <div className="w-40 h-6 border border-slate/20 rounded-full group-hover:border-ink/30 transition-colors" />

        {/* Flowing curved arrow */}
        <svg className="w-6 h-8 text-slate/30 group-hover:text-ink/40 transition-colors" viewBox="0 0 24 32" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <path d="M12 2 C12 12, 12 20, 12 26" />
          <path d="M7 22 L12 28 L17 22" />
        </svg>

        {/* Extracted assets as simple circles */}
        <div className="flex items-center gap-4">
          <div className="w-7 h-7 rounded-full border border-slate/20 group-hover:border-ink/30 transition-colors" />
          <div className="w-7 h-7 rounded-full border border-slate/25 group-hover:border-ink/35 transition-colors" />
          <div className="w-7 h-7 rounded-full border border-slate/20 group-hover:border-ink/30 transition-colors" />
        </div>
      </div>
    </div>
  );
}

/**
 * Minimalistic visual for Lead Discovery tile
 * Simplified table - just lines, no text
 * Overflows/peeks past the card boundary
 */
function LeadsVisual() {
  const rows = [
    { opacity: 1 },
    { opacity: 0.7 },
    { opacity: 0.4 },
    { opacity: 0.15 },
  ];

  return (
    <div className="mt-8 flex justify-center -mb-4 overflow-visible">
      <div className="w-56 border border-slate/20 rounded-xl group-hover:border-ink/30 transition-colors overflow-hidden">
        {/* Header row - just a slightly darker background */}
        <div className="h-6 bg-slate/5 group-hover:bg-ink/5 transition-colors" />
        {/* Table rows - just horizontal lines fading out */}
        {rows.map((row, i) => (
          <div
            key={i}
            className="h-5 border-t border-slate/15 group-hover:border-ink/20 transition-colors"
            style={{ opacity: row.opacity }}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Minimalistic visual for Ad Generation tile
 * Simplified: corner brackets + minimal content shapes
 * No icons, no text
 */
function AdsVisual() {
  return (
    <div className="mt-8 flex justify-center">
      <div className="relative w-40 h-52">
        {/* Corner brackets - top left */}
        <div className="absolute top-0 left-0 w-5 h-5 border-t-2 border-l-2 border-slate/25 rounded-tl-lg group-hover:border-ink/35 transition-colors" />
        {/* Corner brackets - top right */}
        <div className="absolute top-0 right-0 w-5 h-5 border-t-2 border-r-2 border-slate/25 rounded-tr-lg group-hover:border-ink/35 transition-colors" />
        {/* Corner brackets - bottom left */}
        <div className="absolute bottom-0 left-0 w-5 h-5 border-b-2 border-l-2 border-slate/25 rounded-bl-lg group-hover:border-ink/35 transition-colors" />
        {/* Corner brackets - bottom right */}
        <div className="absolute bottom-0 right-0 w-5 h-5 border-b-2 border-r-2 border-slate/25 rounded-br-lg group-hover:border-ink/35 transition-colors" />

        {/* Content area - centered */}
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6">
          {/* Image area - simple rounded rectangle */}
          <div className="w-full h-20 border border-slate/15 rounded-lg group-hover:border-ink/25 transition-colors" />
          {/* Text lines - just strokes */}
          <div className="w-full space-y-2">
            <div className="h-1.5 bg-slate/15 rounded-full w-full group-hover:bg-ink/20 transition-colors" />
            <div className="h-1.5 bg-slate/10 rounded-full w-3/4 group-hover:bg-ink/15 transition-colors" />
          </div>
          {/* CTA - simple pill, no text */}
          <div className="h-5 w-16 border border-slate/20 rounded-full group-hover:border-ink/30 transition-colors" />
        </div>
      </div>
    </div>
  );
}

/**
 * Capabilities - Partners ribbon and bento box grid
 */
export default function Capabilities() {
  const brandCap = CAPABILITIES.find((c) => c.id === "brand");
  const leadsCap = CAPABILITIES.find((c) => c.id === "leads");
  const adsCap = CAPABILITIES.find((c) => c.id === "ads");

  return (
    <section id="capabilities" className="relative z-20 pt-2 pb-20 px-6">
      <div className="max-w-7xl mx-auto">
        {/* Partners integrations ribbon */}
        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3 mb-8">
          <span className="text-sm text-slate w-full text-center md:w-auto">Blot&apos;s partners</span>

          {INTEGRATIONS.map((integration) => (
            <div key={integration.name} className="flex items-center gap-2 opacity-50">
              <Image src={integration.icon} alt={integration.name} width={20} height={20} />
              <span className="text-sm text-slate font-medium hidden md:inline">
                {integration.name}
              </span>
            </div>
          ))}

          <span className="text-sm text-slate">+ more</span>
        </div>

        {/* 3-tile bento layout: 60/40 split */}
        <div className="grid grid-cols-1 md:grid-cols-5 gap-6">
          {/* Left column (60%) - 2 stacked tiles */}
          <div className="md:col-span-3 flex flex-col gap-6">
            {/* Brand Intelligence */}
            <div className="group bg-paper border border-slate/20 rounded-xl p-8 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg overflow-hidden">
              <h3 className="text-2xl font-semibold text-ink mb-3">{brandCap.title}</h3>
              <p className="text-slate leading-relaxed">{brandCap.description}</p>
              <BrandVisual />
            </div>

            {/* Lead Discovery */}
            <div className="group bg-paper border border-slate/20 rounded-xl p-8 pb-2 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg overflow-hidden">
              <h3 className="text-2xl font-semibold text-ink mb-3">{leadsCap.title}</h3>
              <p className="text-slate leading-relaxed">{leadsCap.description}</p>
              <LeadsVisual />
            </div>
          </div>

          {/* Right column (40%) - full height Ad Generation */}
          <div className="md:col-span-2 group bg-paper border border-slate/20 rounded-xl p-8 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg flex flex-col">
            <h3 className="text-2xl font-semibold text-ink mb-3">{adsCap.title}</h3>
            <p className="text-slate leading-relaxed">{adsCap.description}</p>
            <div className="flex-1 flex items-center justify-center">
              <AdsVisual />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
