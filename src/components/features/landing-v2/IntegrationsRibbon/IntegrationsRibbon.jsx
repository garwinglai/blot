import Image from "next/image";
import { INTEGRATIONS_V2 } from "@/content/landing-v2";

export default function IntegrationsRibbon() {
  return (
    <section className="relative z-20 pt-2 px-6">
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3 mb-8">
          <span className="text-sm text-slate w-full text-center md:w-auto">
            Blot&apos;s friends
          </span>

          {INTEGRATIONS_V2.map((integration) => {
            const size = integration.size ?? 20;
            return (
              <div key={integration.name} className="flex items-center gap-2 opacity-50">
                <Image
                  src={integration.icon}
                  alt={integration.name}
                  width={size}
                  height={size}
                  unoptimized
                />
                <span className="text-sm text-slate font-medium hidden md:inline">
                  {integration.name}
                </span>
              </div>
            );
          })}

          <span className="text-sm text-slate">+ more</span>
        </div>
      </div>
    </section>
  );
}
