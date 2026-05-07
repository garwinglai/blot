import { PILLARS } from "@/content/landing-v2";

export default function ThreePillars() {
  return (
    <section className="relative z-20 pt-12 pb-8 px-6">
      <div className="max-w-6xl mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {PILLARS.map((pillar) => (
            <div
              key={pillar.id}
              className="bg-paper border border-ink/25 rounded-xl p-6"
            >
              <h3 className="text-xl font-semibold text-ink mb-2">{pillar.title}</h3>
              <p className="text-sm text-slate leading-relaxed">{pillar.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
