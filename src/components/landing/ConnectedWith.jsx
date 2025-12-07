import Image from "next/image";
import { INTEGRATIONS } from "./data";

export default function ConnectedWith() {
  return (
    <section className="pt-0 pb-16 px-6 bg-paper">
      <div className="max-w-7xl mx-auto">
        <h2 className="text-lg text-slate text-center mb-6">Connected to</h2>

        <div className="flex flex-wrap items-center justify-center gap-x-12 gap-y-8">
          {INTEGRATIONS.map((integration) => (
            <div key={integration.name} className="flex items-center gap-3">
              <Image
                src={integration.icon}
                alt={integration.name}
                width={32}
                height={32}
              />
              <span className="text-lg text-ink font-medium">
                {integration.name}
              </span>
            </div>
          ))}
        </div>

        <p className="text-sm text-slate text-center mt-6">
          With more coming soon
        </p>
      </div>
    </section>
  );
}
