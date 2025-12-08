import Image from "next/image";
import { CAPABILITIES, INTEGRATIONS } from "./data";

/**
 * Capabilities - Connected to ribbon and bento box grid
 * @param {Object} props
 * @param {React.RefObject} props.connectedToRef - Ref for measuring Connected to ribbon height
 */
export default function Capabilities({ connectedToRef }) {
  return (
    <section id="capabilities" className="relative z-20 pt-2 pb-20 px-6">
      <div className="max-w-7xl mx-auto">
        {/* Connected to - icons only on mobile, icons + names on desktop */}
        <div ref={connectedToRef} className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3 mb-8">
          <span className="text-sm text-slate w-full text-center md:w-auto">Connected to</span>

          {INTEGRATIONS.map((integration) => (
            <div key={integration.name} className="flex items-center gap-2 opacity-50">
              <Image
                src={integration.icon}
                alt={integration.name}
                width={20}
                height={20}
              />
              <span className="text-sm text-slate font-medium hidden md:inline">
                {integration.name}
              </span>
            </div>
          ))}

          <span className="text-sm text-slate">+ more</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-6 auto-rows-fr">
          {CAPABILITIES.map((capability) => (
            <div
              key={capability.title}
              className={`${
                capability.size === "large" ? "md:col-span-3" : "md:col-span-2"
              } bg-paper border border-slate/20 rounded-xl p-8 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg`}
            >
              <div
                className={
                  capability.comingSoon ? "flex items-center gap-3 mb-3" : "mb-3"
                }
              >
                <h3 className="text-2xl font-semibold text-ink">
                  {capability.title}
                </h3>
                {capability.comingSoon && (
                  <span className="px-2.5 py-0.5 bg-grape text-paper text-xs font-medium rounded-md whitespace-nowrap">
                    Release 1.0 
                  </span>
                )}
              </div>
              <p className="text-slate leading-relaxed">
                {capability.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
