import { CAPABILITIES_V2 } from "@/content/landing-v2";
import StrategyVisual from "./StrategyVisual";
import MonitoringVisual from "./MonitoringVisual";
import OperationsVisual from "./OperationsVisual";

function CardCopy({ headline, subline, description }) {
  return (
    <>
      <h3 className="text-2xl font-semibold text-ink mb-2">{headline}</h3>
      <p className="text-base text-ink/80 leading-relaxed mb-3">{subline}</p>
      <p className="text-sm text-slate leading-relaxed">{description}</p>
    </>
  );
}

export default function CapabilitiesV2() {
  const strategy = CAPABILITIES_V2.find((c) => c.id === "strategy");
  const monitoring = CAPABILITIES_V2.find((c) => c.id === "monitoring");
  const operations = CAPABILITIES_V2.find((c) => c.id === "operations");

  return (
    <section id="capabilities" className="relative z-20 pt-2 pb-20 px-6">
      <div className="max-w-7xl mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-6">
          <div className="md:col-span-3 flex flex-col gap-6">
            <div className="group bg-paper border border-slate/20 rounded-xl p-8 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg overflow-hidden">
              <CardCopy
                headline={strategy.headline}
                subline={strategy.subline}
                description={strategy.description}
              />
              <StrategyVisual />
            </div>

            <div className="group bg-paper border border-slate/20 rounded-xl p-8 pb-2 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg overflow-hidden">
              <CardCopy
                headline={monitoring.headline}
                subline={monitoring.subline}
                description={monitoring.description}
              />
              <MonitoringVisual />
            </div>
          </div>

          <div className="md:col-span-2 group bg-paper border border-slate/20 rounded-xl p-8 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg flex flex-col">
            <CardCopy
              headline={operations.headline}
              subline={operations.subline}
              description={operations.description}
            />
            <div className="flex-1 flex items-center justify-center">
              <OperationsVisual />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
