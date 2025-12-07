import { CAPABILITIES } from "./data";

export default function Capabilities() {
  return (
    <section id="capabilities" className="py-20 px-6 bg-paper">
      <div className="max-w-7xl mx-auto">
        <div className="relative mb-12">
          {/* Bracket decoration - behind text */}
          <div className="absolute top-1/2 left-0 right-0 pointer-events-none">
            <div className="flex">
              <div className="w-0.5 h-4 bg-ink"></div>
              <div className="flex-1 h-0.5 bg-ink"></div>
              <div className="w-0.5 h-4 bg-ink"></div>
            </div>
          </div>

          {/* Text on top */}
          <div className="relative flex justify-center">
            <h2 className="text-3xl font-semibold text-ink bg-paper px-6 relative z-10">
              Blot does it all
            </h2>
          </div>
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
                  <span className="px-2.5 py-0.5 bg-plum/10 text-plum text-xs font-medium rounded-md whitespace-nowrap">
                    Coming soon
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
