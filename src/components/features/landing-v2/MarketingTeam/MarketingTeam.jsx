import { MARKETING_TEAM } from "@/content/landing-v2";
import RoleStack from "./RoleStack";
import ImageGenShowcase from "./ImageGenShowcase";
import CapabilityCard from "./CapabilityCard";

export default function MarketingTeamV2() {
  const { eyebrow, headline, capabilities } = MARKETING_TEAM;

  return (
    <section className="relative z-20 bg-paper px-6 py-20 md:py-28 border-t border-slate/10">
      <div className="max-w-5xl mx-auto">
        <div className="text-center mb-10 md:mb-12">
          <p className="text-xs md:text-sm font-medium uppercase tracking-[0.2em] text-slate mb-3">
            {eyebrow}
          </p>
          <h2 className="text-3xl md:text-4xl font-bold text-ink tracking-tight">{headline}</h2>
        </div>

        <div className="mb-16 md:mb-20">
          <RoleStack />
        </div>

        <div className="mb-12 md:mb-16">
          <ImageGenShowcase />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {capabilities.map((c, i) => (
            <CapabilityCard key={c.id} index={i} {...c} />
          ))}
        </div>
      </div>
    </section>
  );
}
